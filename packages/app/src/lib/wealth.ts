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

/** One tag's expense total over a date range, as `analyticsService.tagSpend` returns it. */
export interface TagSpend {
  readonly tag: string;
  readonly total: number;
  readonly count: number;
}

/** One vault's expense total over a date range next to its monthly budget, as `analyticsService.vaultSpend` returns it. */
export interface VaultSpend {
  readonly vault: string;
  readonly monthlyBudget: number | null;
  readonly spent: number;
}

/** Every field except `kind` fills a `{name}` placeholder in that kind's templates. */
export type SpendingInsight =
  | { readonly kind: 'topTag'; readonly tag: string; readonly percent: number }
  | { readonly kind: 'tagUp'; readonly tag: string; readonly percent: number }
  | { readonly kind: 'budgetNear'; readonly vault: string; readonly percent: number }
  | { readonly kind: 'budgetOver'; readonly vault: string; readonly percent: number }
  | { readonly kind: 'pace'; readonly day: number }
  | { readonly kind: 'frequent'; readonly tag: string; readonly count: number };

// A tag counts as "too much" at this share of the month's spending, but only with enough transactions that one big purchase is not a habit.
const TOP_TAG_SHARE = 0.35;
const TOP_TAG_MIN_COUNT = 3;
// A tag counts as "up" at this rise over last month.
const TAG_UP_RISE = 0.3;
// A budget is "near" from this share, but only when spending is ahead of the calendar by BUDGET_AHEAD_OF_PACE, so a normal 80% on the 25th stays quiet.
const BUDGET_NEAR_SHARE = 0.8;
const BUDGET_AHEAD_OF_PACE = 0.15;
// Too few days of data make a pace guess noise.
const PACE_MIN_DAY = 7;
// The same tag this many times in a week is a habit.
const FREQUENT_MIN_COUNT = 5;

/**
 * Things worth a remark about this month's spending, from per-tag expense totals.
 * A transaction with several tags counts under each, so shares can add up past 100%.
 * This month is usually partial and last month full, so only rises show up early, which is the safe direction.
 */
export const spendingInsights = (current: readonly TagSpend[], previous: readonly TagSpend[], expense: number): SpendingInsight[] => {
  const insights: SpendingInsight[] = [];

  const top = current.reduce<TagSpend | null>((best, t) => (!best || t.total > best.total ? t : best), null);
  if (top && expense > 0 && top.count >= TOP_TAG_MIN_COUNT && top.total / expense >= TOP_TAG_SHARE) {
    insights.push({ kind: 'topTag', tag: top.tag, percent: Math.round((top.total / expense) * 100) });
  }

  // The biggest rise in money, not percent, so a tiny tag doubling does not win.
  let biggest: { tag: TagSpend; prev: number } | null = null;
  for (const tag of current) {
    const prev = previous.find((p) => p.tag === tag.tag)?.total ?? 0;
    if (prev > 0 && tag.total >= prev * (1 + TAG_UP_RISE) && (!biggest || tag.total - prev > biggest.tag.total - biggest.prev)) biggest = { tag, prev };
  }
  if (biggest) insights.push({ kind: 'tagUp', tag: biggest.tag.tag, percent: Math.round((biggest.tag.total / biggest.prev - 1) * 100) });

  return insights;
};

const daysInMonth = (date: Date): number => new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();

/** The vault closest to (or furthest past) its monthly budget, when that is worth a remark. Vaults without a budget are ignored. */
export const budgetInsight = (vaults: readonly VaultSpend[], today: Date): SpendingInsight | null => {
  let worst: { vault: string; ratio: number } | null = null;
  for (const { vault, monthlyBudget, spent } of vaults) {
    const ratio = monthlyBudget && monthlyBudget > 0 ? Number(spent) / Number(monthlyBudget) : 0;
    if (ratio > 0 && (!worst || ratio > worst.ratio)) worst = { vault, ratio };
  }
  if (!worst) return null;

  const percent = Math.round(worst.ratio * 100);
  if (worst.ratio >= 1) return { kind: 'budgetOver', vault: worst.vault, percent };
  const elapsed = today.getDate() / daysInMonth(today);
  return worst.ratio >= BUDGET_NEAR_SHARE && worst.ratio - elapsed >= BUDGET_AHEAD_OF_PACE ? { kind: 'budgetNear', vault: worst.vault, percent } : null;
};

/**
 * The day of the month the income runs out at today's daily spending rate, when that is before month end.
 * ponytail: assumes this month's income so far is all there is. Pay that lands late in the month gives an early false alarm; compare with recurring income if that annoys.
 */
export const paceInsight = ({ income, expense }: MonthTotals, today: Date): SpendingInsight | null => {
  const day = today.getDate();
  if (day < PACE_MIN_DAY || income <= 0 || expense <= 0 || expense >= income) return null;
  const runsOutOn = Math.floor((income / expense) * day);
  return runsOutOn < daysInMonth(today) ? { kind: 'pace', day: runsOutOn } : null;
};

/** The tag bought most often in the last week, from per-tag totals over that week, when it is often enough to be a habit. */
export const frequencyInsight = (week: readonly TagSpend[]): SpendingInsight | null => {
  const top = week.reduce<TagSpend | null>((best, t) => (!best || t.count > best.count ? t : best), null);
  return top && top.count >= FREQUENT_MIN_COUNT ? { kind: 'frequent', tag: top.tag, count: top.count } : null;
};

/** Remarks about real spending. `{name}` placeholders are filled in by `insightLines`. */
export const INSIGHT_LINES: Record<SpendingInsight['kind'], string[]> = {
  topTag: [
    '{tag} again? That is {percent}% of your spending.',
    '{percent}% on {tag}. Bold strategy.',
    'Is {tag} a hobby or a lifestyle? {percent}% of the gold.',
    'Your vault has one true love: {tag}. {percent}%.',
  ],
  tagUp: [
    '{tag} is up {percent}% on last month. Congrats?',
    'Up {percent}% on {tag}. Growth mindset, I see.',
    '{tag} spending jumped {percent}%. Bold.',
    'More {tag} than last month, by {percent}%. Noted.',
  ],
  budgetNear: ['The {vault} budget is {percent}% gone. Steady now.', '{percent}% of {vault} spent. The month is not over, you know.', '{vault} is at {percent}%. Maybe skip the potion shop?'],
  budgetOver: ['{vault} is at {percent}% of budget. Budgets are just suggestions, right?', 'Over the {vault} budget at {percent}%. Bold.', 'Budget? {vault} is at {percent}%.'],
  pace: ['At this pace the gold runs out around day {day}.', 'Gold gone by day {day}. Math is cruel.', 'Day {day}: the vault runs dry. Just saying.'],
  frequent: ['{count} {tag} buys this week. We should talk.', '{tag} again. {count} times in 7 days.', '{count}x {tag} this week. A new routine?'],
};

/** Every remark for one insight, placeholders filled in. The replacer function keeps `$` in a name literal. */
export const insightLines = ({ kind, ...values }: SpendingInsight): string[] =>
  INSIGHT_LINES[kind].map((line) => line.replace(/\{(\w+)\}/g, (_, key: string) => String((values as Record<string, string | number>)[key])));
