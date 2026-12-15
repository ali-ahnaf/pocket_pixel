export type AchievementId = 'daily_log' | 'streak_7' | 'under_budget' | 'savings_month';

export interface AwardDto {
  achievementId: AchievementId;
  title: string;
  xp: number;
  /** Day `YYYY-MM-DD`, ISO week `YYYY-Www` or month `YYYY-MM`, depending on the achievement. */
  period: string;
}

/** Returned after a manual log, so the screen can toast what was earned. */
export interface LogAwardResultDto {
  awards: AwardDto[];
  level: number;
  leveledUp: boolean;
}

export interface GamificationProgressDto {
  xp: number;
  level: number;
  /** XP earned since the current level began. */
  xpIntoLevel: number;
  /** XP the current level needs to reach the next one. */
  xpForNextLevel: number;
  recentAwards: AwardDto[];
}
