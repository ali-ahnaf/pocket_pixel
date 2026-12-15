import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import type { AchievementId } from '@expense-tracker/shared';
import { User } from './User.entity';
import { BaseEntity } from './BaseEntity';

/** One earned achievement. The unique index is what limits each achievement to once per period. */
@Entity('achievement_awards')
@Index('IDX_achievement_awards_user_achievement_period', ['userId', 'achievementId', 'period'], { unique: true })
export class AchievementAward extends BaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar' })
  userId: string;

  @Column({ type: 'varchar', length: 50 })
  achievementId: AchievementId;

  // Day `YYYY-MM-DD`, ISO week `YYYY-Www` or month `YYYY-MM`, depending on the achievement.
  @Column({ type: 'varchar', length: 10 })
  period: string;

  // Copied from the catalog at award time, so retuning XP later does not rewrite history.
  @Column({ type: 'integer' })
  xp: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;
}
