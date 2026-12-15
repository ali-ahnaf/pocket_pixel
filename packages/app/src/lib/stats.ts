import type { TransactionDto, VaultDto } from '@expense-tracker/shared';
import { CHART_MAX_SERIES, type ChartSeries } from '../components/stats/chartPalette';
import { toIsoDate } from './formatters';

export const UNTAGGED = 'Untagged';
export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const TOP_DRAINS = 5;

/** One step on the time axis: a day of the selected month, or a month of all time. */
interface Bucket {
  key: string;
  label: string;
}

interface StatsRow {
  bucket: string;
  vaultId: string | null;
  type: string;
  total: number;
}

/** A period reduced to the same shape whether it is one month or all time, so every section works for both. */
export interface StatsSource {
  isAllTime: boolean;
  buckets: Bucket[];
  /** How many buckets the average is spread over. Days still ahead in the current month do not count. */
  elapsed: number;
  rows: StatsRow[];
  tagTotals: { label: string; amount: number }[];
  topDrains: TransactionDto[];
}

export interface Allocation {
  label: string;
  amount: number;
  percent: number;
}

export interface VaultSaving {
  vault: VaultDto;
  income: number;
  spent: number;
  savings: number;
  /** Monthly budget, 0 when the vault has none. */
  budget: number;
  /** Spending to hold against the budget: the month's total, or the monthly average for all time. */
  budgetSpent: number;
}

export interface DerivedStats {
  isAllTime: boolean;
  totalIncome: number;
  totalExpenses: number;
  /** Cumulative net per bucket. Empty when the period has no transactions. */
  netLine: number[];
  averageExpense: number;
  /** The bucket with the highest spend, null when nothing was spent. */
  peakExpense: { label: string; amount: number } | null;
  allocation: Allocation[];
  vaultSavings: VaultSaving[];
  chartLabels: string[];
  chartSeries: ChartSeries[];
  topDrains: TransactionDto[];
}

const sum = (values: readonly number[]): number => values.reduce((total, v) => total + v, 0);

/** Every month from the earliest to the latest key, so months without data still get a bucket. `keys` are YYYY-MM. */
function monthBuckets(keys: string[]): Bucket[] {
  const sorted = [...keys].sort();
  if (sorted.length === 0) return [];
  const last = sorted[sorted.length - 1];
  const buckets: Bucket[] = [];
  let [year, month] = sorted[0].split('-').map(Number);
  let key = sorted[0];
  while (key <= last) {
    buckets.push({ key, label: `${MONTH_NAMES[month - 1]} ${year}` });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    key = `${year}-${String(month).padStart(2, '0')}`;
  }
  return buckets;
}

/** `transactions` are the month's, already narrowed to the selected vaults. `period` is YYYY-MM. */
export function monthSource(transactions: TransactionDto[], period: string, today: Date = new Date()): StatsSource {
  const [year, month] = period.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const buckets = Array.from({ length: daysInMonth }, (_, i) => ({ key: `${period}-${String(i + 1).padStart(2, '0')}`, label: `${MONTH_NAMES[month - 1]} ${i + 1}` }));
  const rows = transactions.map((t) => ({ bucket: t.date.slice(0, 10), vaultId: t.vaultId, type: t.type, total: t.amount }));
  const expenses = transactions.filter((t) => t.type === 'expense');

  const tagTotals: Record<string, number> = {};
  expenses.forEach((t) => {
    const labels = t.tags.length > 0 ? t.tags.map((tag) => tag.name) : [UNTAGGED];
    labels.forEach((label) => (tagTotals[label] = (tagTotals[label] ?? 0) + t.amount));
  });

  const isCurrent = toIsoDate(today).startsWith(period);
  const lastSpendDay = Math.max(0, ...expenses.map((t) => Number(t.date.slice(8, 10))));
  return {
    isAllTime: false,
    buckets,
    elapsed: isCurrent ? Math.max(today.getDate(), lastSpendDay) : daysInMonth,
    rows,
    tagTotals: Object.entries(tagTotals).map(([label, amount]) => ({ label, amount })),
    topDrains: expenses.sort((a, b) => b.amount - a.amount).slice(0, TOP_DRAINS),
  };
}

/** Builds all time from SQL aggregates, so the full transactions table is never loaded. */
export function allTimeSource(rows: { month: string; vaultId: string | null; type: string; total: number }[], tags: { tag: string | null; total: number }[], topDrains: TransactionDto[]): StatsSource {
  const buckets = monthBuckets(rows.map((r) => r.month));
  return {
    isAllTime: true,
    buckets,
    elapsed: buckets.length,
    rows: rows.map((r) => ({ bucket: r.month, vaultId: r.vaultId, type: r.type, total: Number(r.total) })),
    tagTotals: tags.map((t) => ({ label: t.tag ?? UNTAGGED, amount: Number(t.total) })),
    topDrains,
  };
}

/** `vaults` are the selected ones. Spending outside them (no vault, or a deleted one) is charted as "No vault". */
export function deriveStats(source: StatsSource, vaults: VaultDto[]): DerivedStats {
  const { isAllTime, buckets, elapsed, rows, tagTotals, topDrains } = source;
  const bucketIndex = new Map(buckets.map((b, i) => [b.key, i]));
  const totalOf = (type: string, vaultId?: string): number => sum(rows.filter((r) => r.type === type && (vaultId === undefined || r.vaultId === vaultId)).map((r) => r.total));
  const perBucket = (matching: StatsRow[]): number[] => {
    const values: number[] = Array(buckets.length).fill(0);
    matching.forEach((r) => {
      const i = bucketIndex.get(r.bucket);
      if (i !== undefined) values[i] += r.total;
    });
    return values;
  };

  const totalIncome = totalOf('income');
  const totalExpenses = totalOf('expense');
  const income = perBucket(rows.filter((r) => r.type === 'income'));
  const expenseRows = rows.filter((r) => r.type === 'expense');
  const expenses = perBucket(expenseRows);
  let running = 0;
  const netLine = rows.length > 0 ? income.map((v, i) => (running += v - expenses[i])) : [];
  const peak = Math.max(0, ...expenses);

  const vaultIds = new Set(vaults.map((v) => v.id));
  const series = [
    ...vaults.map((v) => ({ name: v.name, values: perBucket(expenseRows.filter((r) => r.vaultId === v.id)) })),
    { name: 'No vault', values: perBucket(expenseRows.filter((r) => r.vaultId === null || !vaultIds.has(r.vaultId))) },
  ]
    .filter((s) => sum(s.values) > 0)
    .sort((a, b) => sum(b.values) - sum(a.values));
  const overflow = series.slice(CHART_MAX_SERIES);
  const chartSeries: ChartSeries[] = series.slice(0, CHART_MAX_SERIES);
  if (overflow.length > 0) chartSeries.push({ name: `Other (${overflow.length})`, values: buckets.map((_, i) => sum(overflow.map((s) => s.values[i]))) });

  return {
    isAllTime,
    totalIncome,
    totalExpenses,
    netLine,
    averageExpense: elapsed > 0 ? totalExpenses / elapsed : 0,
    peakExpense: peak > 0 ? { label: buckets[expenses.indexOf(peak)].label, amount: peak } : null,
    allocation: totalExpenses > 0 ? [...tagTotals].sort((a, b) => b.amount - a.amount).map(({ label, amount }) => ({ label, amount, percent: Math.round((amount / totalExpenses) * 100) })) : [],
    vaultSavings: vaults.map((vault) => {
      const vaultIncome = totalOf('income', vault.id);
      const spent = totalOf('expense', vault.id);
      return {
        vault,
        income: vaultIncome,
        spent,
        savings: vaultIncome - spent,
        budget: Number(vault.monthlyBudget ?? 0),
        budgetSpent: isAllTime ? spent / Math.max(elapsed, 1) : spent,
      };
    }),
    chartLabels: buckets.map((b) => b.label),
    chartSeries,
    topDrains,
  };
}
