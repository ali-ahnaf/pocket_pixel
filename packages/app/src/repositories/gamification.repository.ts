import { DataSource, Repository } from 'typeorm';
import type { AchievementId } from '@expense-tracker/shared';
import { AppDataSource } from '../db/data-source';
import { AchievementAward } from '../entities/AchievementAward.entity';

/**
 * Data-access layer for achievement awards. The TypeORM repository is resolved
 * lazily per call so the class can be constructed before the DataSource is
 * initialized, and so a different DataSource can be injected in tests.
 */
export class GamificationRepository {
  constructor(private readonly dataSource: DataSource = AppDataSource) {}

  private get repo(): Repository<AchievementAward> {
    return this.dataSource.getRepository(AchievementAward);
  }

  hasAward(userId: string, achievementId: AchievementId, period: string): Promise<boolean> {
    return this.repo.existsBy({ userId, achievementId, period });
  }

  /** Saves the award unless one exists for this period. Returns null when it already did. */
  async insertIfAbsent(data: Pick<AchievementAward, 'userId' | 'achievementId' | 'period' | 'xp'>): Promise<AchievementAward | null> {
    if (await this.hasAward(data.userId, data.achievementId, data.period)) return null;
    try {
      return await this.repo.save(this.repo.create(data));
    } catch (err) {
      // Two calls raced past the check above. The unique index let one win, so this one found it already awarded.
      if (await this.hasAward(data.userId, data.achievementId, data.period)) return null;
      throw err;
    }
  }

  async sumXp(userId: string): Promise<number> {
    return (await this.repo.sum('xp', { userId })) ?? 0;
  }

  listRecent(userId: string, limit: number): Promise<AchievementAward[]> {
    return this.repo.find({ where: { userId }, order: { createdAt: 'DESC' }, take: limit });
  }

  /** The newest periods this achievement was earned in, latest first. */
  async recentPeriods(userId: string, achievementId: AchievementId, limit: number): Promise<string[]> {
    const rows = await this.repo.find({ select: { period: true }, where: { userId, achievementId }, order: { period: 'DESC' }, take: limit });
    return rows.map((row) => row.period);
  }
}
