import type { AnalyticsRow } from '../repositories/analytics.repository';
import { monthTotals, wealthEvent, wealthTier } from '../lib/wealth';

describe('wealthTier', () => {
  it.each([
    [{ income: 0, expense: 0 }, 'tight'],
    [{ income: 0, expense: 50 }, 'broke'],
    [{ income: 1000, expense: 1200 }, 'broke'],
    [{ income: 1000, expense: 950 }, 'tight'],
    [{ income: 1000, expense: 900 }, 'comfy'],
    [{ income: 1000, expense: 701 }, 'comfy'],
    [{ income: 1000, expense: 700 }, 'rich'],
    [{ income: 1000, expense: 0 }, 'rich'],
  ])('%o is %s', (totals, tier) => {
    expect(wealthTier(totals)).toBe(tier);
  });
});

describe('monthTotals', () => {
  const rows: AnalyticsRow[] = [
    { month: '03', type: 'income', total: '500', count: '1' },
    { month: '03', type: 'expense', total: '120.5', count: '2' },
    { month: '04', type: 'income', total: '900', count: '1' },
  ];

  it('sums only the requested month, matching the zero-padded SQLite month', () => {
    expect(monthTotals(rows, 3)).toEqual({ income: 500, expense: 120.5 });
  });

  it('returns zeros for a month without rows', () => {
    expect(monthTotals(rows, 12)).toEqual({ income: 0, expense: 0 });
  });
});

describe('wealthEvent', () => {
  const base = { income: 100, expense: 50 };

  it('reports new income, even when spending also rose', () => {
    expect(wealthEvent(base, { income: 150, expense: 80 })).toBe('income');
  });

  it('reports new spending', () => {
    expect(wealthEvent(base, { income: 100, expense: 60 })).toBe('expense');
  });

  it('reports nothing when totals did not grow', () => {
    expect(wealthEvent(base, { income: 100, expense: 40 })).toBeNull();
  });
});
