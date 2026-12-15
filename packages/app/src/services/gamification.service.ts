import type { AchievementId, AwardDto, GamificationProgressDto, LogAwardResultDto } from '@expense-tracker/shared';
import { ACHIEVEMENTS, STREAK_DAYS, areConsecutiveDays, dayKey, isoWeekKey, levelForXp, previousMonth, xpForLevel } from '../lib/gamification';
import type { AnalyticsRepository } from '../repositories/analytics.repository';
import type { GamificationRepository } from '../repositories/gamification.repository';
import { analyticsRepository, gamificationRepository } from '../repositories';
import { logger } from '.';

const RECENT_AWARDS = 5;

/**
 * XP, levels and achievements. Every award is one `achievement_awards` row; XP is
 * their sum and the level is derived, so there is no counter to drift. The unique
 * index on (user, achievement, period) is what limits an award to once per period.
 * Repositories are injected (default to the shared singletons) so the service can
 * be unit-tested against mocks.
 */
export class GamificationService {
  constructor(
    private readonly awards: GamificationRepository = gamificationRepository,
    private readonly analytics: AnalyticsRepository = analyticsRepository,
  ) {}

  /** Awards `achievementId` for `period` unless already earned. Returns null when it was. */
  private async award(userId: string, achievementId: AchievementId, period: string): Promise<AwardDto | null> {
    const { title, xp } = ACHIEVEMENTS[achievementId];
    const saved = await this.awards.insertIfAbsent({ userId, achievementId, period, xp });
    if (!saved) return null;

    logger.info('Awarded achievement', { userId, achievementId, period });
    return { achievementId, title, xp, period };
  }

  /** Call after the user logs a transaction by hand. Awards the daily log and, on the 7th day in a row, the streak. */
  async recordLog(userId: string, today: Date = new Date()): Promise<LogAwardResultDto> {
    const xpBefore = await this.awards.sumXp(userId);
    const awards: AwardDto[] = [];

    const daily = await this.award(userId, 'daily_log', dayKey(today));
    if (daily) {
      awards.push(daily);
      const days = await this.awards.recentPeriods(userId, 'daily_log', STREAK_DAYS);
      const streak = areConsecutiveDays(days, STREAK_DAYS) ? await this.award(userId, 'streak_7', isoWeekKey(today)) : null;
      if (streak) awards.push(streak);
    }

    const level = levelForXp(xpBefore + awards.reduce((sum, a) => sum + a.xp, 0));
    return { awards, level, leveledUp: level > levelForXp(xpBefore) };
  }

  /** Same as `recordLog` for a transaction that was parsed from an email or SMS. Never throws: the import already succeeded and has no screen to show an error on. */
  async recordImport(userId: string, today: Date = new Date()): Promise<void> {
    try {
      await this.recordLog(userId, today);
    } catch (err) {
      logger.warn('Award XP for import failed', { userId, err });
    }
  }

  /**
   * Awards last month's achievements once the month has closed: under budget in every
   * budgeted vault, and income above expense. Safe to call on every app open. A month
   * with no expenses earns nothing, so an unused app cannot farm XP.
   */
  async evaluateLastMonth(userId: string, today: Date = new Date()): Promise<LogAwardResultDto> {
    const { month, from, to } = previousMonth(today);
    const xpBefore = await this.awards.sumXp(userId);
    const awards: AwardDto[] = [];

    const pending: AchievementId[] = [];
    for (const id of ['under_budget', 'savings_month'] as const) {
      if (!(await this.awards.hasAward(userId, id, month))) pending.push(id);
    }

    if (pending.length > 0) {
      const [totals] = await this.analytics.monthTotals(userId, { from, to });
      const spent = Number(totals?.expense ?? 0);

      if (spent > 0 && pending.includes('under_budget')) {
        const budgeted = (await this.analytics.vaultSpend(userId, { from, to })).filter((v) => v.monthlyBudget != null);
        if (budgeted.length > 0 && budgeted.every((v) => Number(v.spent) <= Number(v.monthlyBudget))) {
          const award = await this.award(userId, 'under_budget', month);
          if (award) awards.push(award);
        }
      }
      if (spent > 0 && pending.includes('savings_month') && Number(totals?.income) > spent) {
        const award = await this.award(userId, 'savings_month', month);
        if (award) awards.push(award);
      }
    }

    const level = levelForXp(xpBefore + awards.reduce((sum, a) => sum + a.xp, 0));
    return { awards, level, leveledUp: level > levelForXp(xpBefore) };
  }

  async progress(userId: string): Promise<GamificationProgressDto> {
    const xp = await this.awards.sumXp(userId);
    const level = levelForXp(xp);
    const recent = await this.awards.listRecent(userId, RECENT_AWARDS);

    return {
      xp,
      level,
      xpIntoLevel: xp - xpForLevel(level),
      xpForNextLevel: xpForLevel(level + 1) - xpForLevel(level),
      recentAwards: recent.map((row) => ({ achievementId: row.achievementId, title: ACHIEVEMENTS[row.achievementId].title, xp: row.xp, period: row.period })),
    };
  }
}
