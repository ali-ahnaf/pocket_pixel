import type { AnalyticsRow } from '../repositories/analytics.repository';

export type WealthTier = 'broke' | 'tight' | 'comfy' | 'rich';
export type WealthEvent = 'income' | 'expense';

export interface MonthTotals {
  readonly income: number;
  readonly expense: number;
}

/**
 * Money status from one month's totals, as the share of income left over.
 * A share, not an amount, so the thresholds hold in any currency. No activity yet reads as 'tight'.
 */
export const wealthTier = ({ income, expense }: MonthTotals): WealthTier => {
  if (expense > income) return 'broke';
  if (income <= 0) return 'tight';
  const saved = (income - expense) / income;
  if (saved < 0.1) return 'tight';
  if (saved < 0.3) return 'comfy';
  return 'rich';
};

/** Picks one month out of `analyticsService.monthly` rows. `month` is 1-12. */
export const monthTotals = (rows: AnalyticsRow[], month: number): MonthTotals => {
  const key = String(month).padStart(2, '0');
  const sum = (type: string): number => rows.filter((r) => r.month === key && r.type === type).reduce((s, r) => s + Number(r.total), 0);
  return { income: sum('income'), expense: sum('expense') };
};

/** What changed between two reads of the same month: new income wins over new spending. */
export const wealthEvent = (prev: MonthTotals, next: MonthTotals): WealthEvent | null => {
  if (next.income > prev.income) return 'income';
  if (next.expense > prev.expense) return 'expense';
  return null;
};
