import type { TransactionDto, VaultDto } from '@expense-tracker/shared';
import { allTimeSource, deriveStats, monthSource, UNTAGGED } from '../lib/stats';

const vault = (id: string, monthlyBudget: number | null = null): VaultDto => ({ id, userId: 'u', name: id, description: '', icon: null, backgroundColor: null, isDefault: false, monthlyBudget });

const tx = (date: string, type: 'income' | 'expense', amount: number, vaultId: string | null = 'main', tags: string[] = []): TransactionDto => ({
  id: `${date}-${type}-${amount}`,
  userId: 'u',
  title: null,
  amount,
  type,
  date,
  vaultId,
  vault: null,
  tags: tags.map((name) => ({ id: name, name })) as TransactionDto['tags'],
  isCommitted: true,
  createdAt: '',
  updatedAt: '',
});

describe('deriveStats for a month', () => {
  const transactions = [tx('2026-11-01', 'income', 100), tx('2026-11-02', 'expense', 10, 'main', ['Food']), tx('2026-11-09', 'expense', 30, 'cash'), tx('2026-11-09', 'expense', 5, null, ['Food'])];

  it('fills every section, with the peak day matching the chart total for that day', () => {
    const stats = deriveStats(monthSource(transactions, '2026-11', new Date(2026, 11, 16)), [vault('main', 50), vault('cash')]);

    expect(stats).toMatchObject({ isAllTime: false, totalIncome: 100, totalExpenses: 45, averageExpense: 1.5, peakExpense: { label: 'Nov 9', amount: 35 } });
    expect(stats.netLine).toHaveLength(30);
    expect(stats.netLine[0]).toBe(100);
    expect(stats.netLine[29]).toBe(55);
    expect(stats.allocation).toEqual([
      { label: UNTAGGED, amount: 30, percent: 67 },
      { label: 'Food', amount: 15, percent: 33 },
    ]);
    expect(stats.chartSeries.map((s) => [s.name, s.values[8]])).toEqual([
      ['cash', 30],
      ['main', 0],
      ['No vault', 5],
    ]);
    expect(stats.vaultSavings[0]).toMatchObject({ income: 100, spent: 10, savings: 90, budget: 50, budgetSpent: 10 });
    expect(stats.topDrains.map((t) => t.amount)).toEqual([30, 10, 5]);
  });

  it('averages the current month over the days so far, not the whole month', () => {
    expect(deriveStats(monthSource(transactions, '2026-11', new Date(2026, 10, 15)), []).averageExpense).toBe(3);
    // A future-dated expense stretches the span instead of inflating the average.
    expect(deriveStats(monthSource(transactions, '2026-11', new Date(2026, 10, 3)), []).averageExpense).toBe(5);
  });

  it('is empty without transactions', () => {
    expect(deriveStats(monthSource([], '2026-11'), [vault('main')])).toMatchObject({ netLine: [], averageExpense: 0, peakExpense: null, allocation: [], chartSeries: [], topDrains: [] });
  });
});

describe('deriveStats for all time', () => {
  it('fills the same sections from monthly aggregates, with gap months and a year change', () => {
    const top = [tx('2026-01-10', 'expense', 60)];
    const source = allTimeSource(
      [
        { month: '2025-11', vaultId: 'main', type: 'income', total: 200 },
        { month: '2025-11', vaultId: 'main', type: 'expense', total: 20 },
        { month: '2026-01', vaultId: 'main', type: 'expense', total: 70 },
      ],
      [
        { tag: 'Food', total: 60 },
        { tag: null, total: 30 },
      ],
      top,
    );
    const stats = deriveStats(source, [vault('main', 25)]);

    expect(stats.chartLabels).toEqual(['Nov 2025', 'Dec 2025', 'Jan 2026']);
    expect(stats.chartSeries).toEqual([{ name: 'main', values: [20, 0, 70] }]);
    expect(stats.netLine).toEqual([180, 180, 110]);
    expect(stats).toMatchObject({ isAllTime: true, averageExpense: 30, peakExpense: { label: 'Jan 2026', amount: 70 }, topDrains: top });
    expect(stats.allocation.map((a) => a.label)).toEqual(['Food', UNTAGGED]);
    // A monthly budget is held against the monthly average.
    expect(stats.vaultSavings[0]).toMatchObject({ spent: 90, budget: 25, budgetSpent: 30 });
  });

  it('folds vaults past the palette into one series and handles no data', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    const rows = ids.map((vaultId, i) => ({ month: '2026-01', vaultId, type: 'expense', total: 60 - i * 10 }));
    expect(
      deriveStats(
        allTimeSource(rows, [], []),
        ids.map((id) => vault(id)),
      ).chartSeries.at(-1),
    ).toEqual({ name: 'Other (2)', values: [30] });
    expect(deriveStats(allTimeSource([], [], []), [vault('a')])).toMatchObject({ netLine: [], averageExpense: 0, peakExpense: null, chartLabels: [] });
  });
});
