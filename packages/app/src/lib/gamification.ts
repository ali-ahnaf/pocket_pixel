import type { AchievementId, LogAwardResultDto } from '@expense-tracker/shared';
import { toIsoDate } from './formatters';

export type AchievementPeriod = 'day' | 'week' | 'month';

export interface Achievement {
  title: string;
  xp: number;
  period: AchievementPeriod;
}

// Tune XP here. Awards copy the XP at award time, so changing it never rewrites history.
export const ACHIEVEMENTS: Record<AchievementId, Achievement> = {
  daily_log: { title: 'Daily log', xp: 10, period: 'day' },
  streak_7: { title: '7 day streak', xp: 50, period: 'week' },
  under_budget: { title: 'Under budget', xp: 100, period: 'month' },
  savings_month: { title: 'Savings month', xp: 100, period: 'month' },
};

export const STREAK_DAYS = 7;

/** Going from level n to n + 1 costs this many XP times n. */
const XP_PER_LEVEL_STEP = 100;

/** Total XP at which `level` begins: level 1 at 0, level 2 at 100, level 3 at 300, level 4 at 600. */
export const xpForLevel = (level: number): number => (XP_PER_LEVEL_STEP * level * (level - 1)) / 2;

export const levelForXp = (xp: number): number => {
  let level = 1;
  while (xp >= xpForLevel(level + 1)) level++;
  return level;
};

export const dayKey = (date: Date): string => toIsoDate(date);

export const monthKey = (date: Date): string => toIsoDate(date).slice(0, 7);

/** ISO 8601 week, `YYYY-Www`. The week belongs to the year of its Thursday. */
export const isoWeekKey = (date: Date): string => {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const week = Math.ceil(((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
};

/** The calendar month before `today`: its `YYYY-MM` key and inclusive date range. */
export const previousMonth = (today: Date): { month: string; from: string; to: string } => {
  const from = toIsoDate(new Date(today.getFullYear(), today.getMonth() - 1, 1));
  const to = toIsoDate(new Date(today.getFullYear(), today.getMonth(), 0));
  return { month: from.slice(0, 7), from, to };
};

/** True when `days` (`YYYY-MM-DD`, any order) are `count` consecutive calendar days. */
export const areConsecutiveDays = (days: string[], count: number): boolean => {
  if (days.length < count) return false;
  const sorted = [...days].sort();
  return sorted.every((day, i) => i === 0 || Date.parse(`${day}T00:00:00Z`) - Date.parse(`${sorted[i - 1]}T00:00:00Z`) === 86_400_000);
};

/** Toast text for what was just earned, or null when nothing was. */
export const awardMessage = ({ awards, level, leveledUp }: LogAwardResultDto): string | null => {
  if (awards.length === 0) return null;
  const earned = awards.map((a) => `+${a.xp} XP ${a.title}`).join(', ');
  return leveledUp ? `${earned}. Level up! You are level ${level}` : earned;
};
