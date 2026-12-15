import { AppDataSource } from '../db/data-source';
import { initDatabase } from '../db/init';
import { AchievementAward } from '../entities/AchievementAward.entity';
import { User } from '../entities/User.entity';
import { areConsecutiveDays, isoWeekKey, levelForXp, previousMonth, xpForLevel } from '../lib/gamification';
import type { AnalyticsRepository } from '../repositories/analytics.repository';
import { GamificationRepository } from '../repositories/gamification.repository';
import { GamificationService } from '../services/gamification.service';

jest.mock('../services', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

type AnalyticsMock = jest.Mocked<Pick<AnalyticsRepository, 'monthTotals' | 'vaultSpend'>>;

describe('level curve', () => {
  it('starts level 2 at 100 XP, level 3 at 300 and level 4 at 600', () => {
    expect([xpForLevel(1), xpForLevel(2), xpForLevel(3), xpForLevel(4)]).toEqual([0, 100, 300, 600]);
    expect([0, 99, 100, 299, 300, 599, 600].map(levelForXp)).toEqual([1, 1, 2, 2, 3, 3, 4]);
  });
});

describe('period helpers', () => {
  it('names ISO weeks across a year boundary', () => {
    expect(isoWeekKey(new Date(2026, 0, 1))).toBe('2026-W01');
    expect(isoWeekKey(new Date(2025, 11, 29))).toBe('2026-W01');
    expect(isoWeekKey(new Date(2027, 0, 1))).toBe('2026-W53');
  });

  it('returns the previous month and its date range, across a year boundary', () => {
    expect(previousMonth(new Date(2026, 0, 15))).toEqual({ month: '2025-12', from: '2025-12-01', to: '2025-12-31' });
    expect(previousMonth(new Date(2026, 2, 1))).toEqual({ month: '2026-02', from: '2026-02-01', to: '2026-02-28' });
  });

  it('detects consecutive days', () => {
    const days = ['2026-02-27', '2026-02-28', '2026-03-01'];
    expect(areConsecutiveDays(days, 3)).toBe(true);
    expect(areConsecutiveDays(['2026-03-01', '2026-02-27', '2026-02-28'], 3)).toBe(true);
    expect(areConsecutiveDays(['2026-02-27', '2026-03-01'], 2)).toBe(false);
    expect(areConsecutiveDays(days, 4)).toBe(false);
  });
});

// Real SQL on the in-memory DB, so the unique index is what the tests rely on.
describe('GamificationService', () => {
  let userId: string;
  let analytics: AnalyticsMock;
  let service: GamificationService;
  const repository = new GamificationRepository();

  beforeAll(async () => {
    await initDatabase();
    const user = await AppDataSource.getRepository(User).save({ name: 'Ada', email: 'ada@example.com', password: 'x' });
    userId = user.id;
  });

  beforeEach(async () => {
    await AppDataSource.getRepository(AchievementAward).clear();
    analytics = { monthTotals: jest.fn(), vaultSpend: jest.fn() };
    service = new GamificationService(repository, analytics as unknown as AnalyticsRepository);
  });

  const logDays = async (start: Date, count: number) => {
    const results = [];
    for (let i = 0; i < count; i++) results.push(await service.recordLog(userId, new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
    return results;
  };

  describe('recordLog', () => {
    it('awards the daily log once per day', async () => {
      const day = new Date(2026, 0, 5);
      const first = await service.recordLog(userId, day);
      const second = await service.recordLog(userId, day);

      expect(first.awards).toEqual([{ achievementId: 'daily_log', title: 'Daily log', xp: 10, period: '2026-01-05' }]);
      expect(second.awards).toEqual([]);
      expect((await service.progress(userId)).xp).toBe(10);
    });

    it('awards the streak on the 7th day in a row and levels up', async () => {
      const results = await logDays(new Date(2026, 0, 5), 7);

      expect(results.slice(0, 6).every((r) => r.awards.length === 1)).toBe(true);
      expect(results[6].awards.map((a) => a.achievementId)).toEqual(['daily_log', 'streak_7']);
      expect(results[6]).toMatchObject({ level: 2, leveledUp: true });
    });

    it('awards the streak once per ISO week', async () => {
      await logDays(new Date(2026, 0, 5), 14);

      expect(await repository.recentPeriods(userId, 'streak_7', 10)).toEqual(['2026-W03', '2026-W02']);
    });

    it('does not award the streak after a missed day', async () => {
      await logDays(new Date(2026, 0, 5), 3);
      const results = await logDays(new Date(2026, 0, 9), 5);

      expect(results.flatMap((r) => r.awards).some((a) => a.achievementId === 'streak_7')).toBe(false);
    });
  });

  describe('recordImport', () => {
    it('awards like a manual log and never throws', async () => {
      await service.recordImport(userId, new Date(2026, 0, 5));
      expect((await service.progress(userId)).xp).toBe(10);

      const broken = new GamificationService({ sumXp: jest.fn().mockRejectedValue(new Error('db down')) } as unknown as GamificationRepository, analytics as unknown as AnalyticsRepository);
      await expect(broken.recordImport(userId)).resolves.toBeUndefined();
    });
  });

  describe('evaluateLastMonth', () => {
    const today = new Date(2026, 1, 10);
    const budgeted = (spent: number[], budget: number | null = 100) => spent.map((s, i) => ({ vault: `v${i}`, monthlyBudget: budget, spent: s }));

    it('awards under budget when every budgeted vault is at or under its budget', async () => {
      analytics.monthTotals.mockResolvedValue([{ month: '2026-01', expense: 150, income: 0, count: 3 }]);
      analytics.vaultSpend.mockResolvedValue([...budgeted([100]), { vault: 'free', monthlyBudget: null, spent: 50 }]);

      const result = await service.evaluateLastMonth(userId, today);

      expect(result.awards).toEqual([{ achievementId: 'under_budget', title: 'Under budget', xp: 100, period: '2026-01' }]);
      expect(analytics.vaultSpend).toHaveBeenCalledWith(userId, { from: '2026-01-01', to: '2026-01-31' });
    });

    it('does not award under budget when one vault is over, none has a budget, or nothing was spent', async () => {
      analytics.monthTotals.mockResolvedValue([{ month: '2026-01', expense: 150, income: 0, count: 3 }]);
      analytics.vaultSpend.mockResolvedValueOnce(budgeted([100, 101]));
      expect((await service.evaluateLastMonth(userId, today)).awards).toEqual([]);

      analytics.vaultSpend.mockResolvedValueOnce(budgeted([10], null));
      expect((await service.evaluateLastMonth(userId, today)).awards).toEqual([]);

      analytics.monthTotals.mockResolvedValue([]);
      analytics.vaultSpend.mockResolvedValue(budgeted([0]));
      expect((await service.evaluateLastMonth(userId, today)).awards).toEqual([]);
    });

    it('awards a savings month only when income beats expense', async () => {
      analytics.vaultSpend.mockResolvedValue([]);
      analytics.monthTotals.mockResolvedValueOnce([{ month: '2026-01', expense: 100, income: 100, count: 2 }]);
      expect((await service.evaluateLastMonth(userId, today)).awards).toEqual([]);

      analytics.monthTotals.mockResolvedValueOnce([{ month: '2026-01', expense: 100, income: 100.01, count: 2 }]);
      expect((await service.evaluateLastMonth(userId, today)).awards.map((a) => a.achievementId)).toEqual(['savings_month']);
    });

    it('is idempotent and awards both achievements in one pass', async () => {
      analytics.monthTotals.mockResolvedValue([{ month: '2026-01', expense: 50, income: 500, count: 4 }]);
      analytics.vaultSpend.mockResolvedValue(budgeted([50]));

      const first = await service.evaluateLastMonth(userId, today);
      const second = await service.evaluateLastMonth(userId, today);

      expect(first.awards.map((a) => a.achievementId)).toEqual(['under_budget', 'savings_month']);
      expect(second.awards).toEqual([]);
      expect(await repository.sumXp(userId)).toBe(200);
    });
  });

  describe('progress', () => {
    it('reports the level, progress inside it and the newest awards', async () => {
      await logDays(new Date(2026, 0, 5), 7);
      const progress = await service.progress(userId);

      expect(progress).toMatchObject({ xp: 120, level: 2, xpIntoLevel: 20, xpForNextLevel: 200 });
      expect(progress.recentAwards).toHaveLength(5);
    });
  });

  it('the unique index rejects a second award for the same period', async () => {
    const award = { userId, achievementId: 'daily_log' as const, period: '2026-01-05', xp: 10 };
    await AppDataSource.getRepository(AchievementAward).insert(award);

    await expect(AppDataSource.getRepository(AchievementAward).insert(award)).rejects.toThrow(/UNIQUE/);
    expect(await repository.insertIfAbsent(award)).toBeNull();
  });
});
