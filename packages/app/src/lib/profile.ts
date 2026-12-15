import type { RecurrenceInterval, RecurringDto, TagDto } from '@expense-tracker/shared';

// Occurrences per month. A month is 30 days and 52/12 weeks, so these are estimates, not a schedule.
const PER_MONTH: Record<RecurrenceInterval, number> = { daily: 30, weekly: 52 / 12, monthly: 1, yearly: 1 / 12 };

export const monthlyAmount = (quest: Pick<RecurringDto, 'amount' | 'interval'>): number => Number(quest.amount) * PER_MONTH[quest.interval];

/** What the recurring quests move each month, by direction. Transfers are ignored. */
export const monthlyTotals = (quests: Pick<RecurringDto, 'amount' | 'interval' | 'type'>[]): { income: number; expense: number } => {
  const sum = (type: RecurringDto['type']): number => quests.filter((q) => q.type === type).reduce((total, q) => total + monthlyAmount(q), 0);
  return { income: sum('income'), expense: sum('expense') };
};

/** Most used first, then by name so the order is stable for unused tags. */
export const sortTagsByUsage = (tags: TagDto[], counts: Record<string, number>): TagDto[] => [...tags].sort((a, b) => (counts[b.id] ?? 0) - (counts[a.id] ?? 0) || a.name.localeCompare(b.name));
