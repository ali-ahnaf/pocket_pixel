import type { AnalyticsRow } from '../repositories/analytics.repository';
import { budgetInsight, frequencyInsight, INSIGHT_LINES, insightLines, monthTotals, paceInsight, type SpendingInsight, spendingInsights, wealthEvent, wealthTier } from '../lib/wealth';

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

describe('spendingInsights', () => {
  const food = { tag: 'FOOD', total: 400, count: 8 };
  const rent = { tag: 'RENT', total: 600, count: 1 };

  it('flags a tag with a big share and enough transactions', () => {
    expect(spendingInsights([food, { tag: 'FUN', total: 100, count: 2 }], [], 1000)).toEqual([{ kind: 'topTag', tag: 'FOOD', percent: 40 }]);
  });

  it('ignores a big share from too few transactions', () => {
    expect(spendingInsights([rent], [], 1000)).toEqual([]);
  });

  it('ignores a small top share', () => {
    expect(spendingInsights([{ tag: 'FOOD', total: 300, count: 8 }], [], 1000)).toEqual([]);
  });

  it('flags a tag that rose 30% or more on last month', () => {
    expect(spendingInsights([{ tag: 'FOOD', total: 130, count: 2 }], [{ tag: 'FOOD', total: 100, count: 2 }], 1000)).toEqual([{ kind: 'tagUp', tag: 'FOOD', percent: 30 }]);
  });

  it('ignores a smaller rise and tags with no spending last month', () => {
    expect(
      spendingInsights(
        [
          { tag: 'FOOD', total: 129, count: 2 },
          { tag: 'NEW', total: 50, count: 2 },
        ],
        [{ tag: 'FOOD', total: 100, count: 2 }],
        1000,
      ),
    ).toEqual([]);
  });

  it('picks the rise worth the most money, not the biggest percent', () => {
    const current = [
      { tag: 'COFFEE', total: 20, count: 2 },
      { tag: 'FOOD', total: 300, count: 2 },
    ];
    const previous = [
      { tag: 'COFFEE', total: 5, count: 1 },
      { tag: 'FOOD', total: 200, count: 2 },
    ];
    expect(spendingInsights(current, previous, 1000)).toEqual([{ kind: 'tagUp', tag: 'FOOD', percent: 50 }]);
  });

  it('returns nothing without spending', () => {
    expect(spendingInsights([], [], 0)).toEqual([]);
  });
});

describe('budgetInsight', () => {
  // Day 10 of a 30-day month: a third of the month has passed.
  const today = new Date(2026, 5, 10);

  it('flags a vault over budget at any point in the month', () => {
    expect(budgetInsight([{ vault: 'Main', monthlyBudget: 500, spent: 600 }], today)).toEqual({ kind: 'budgetOver', vault: 'Main', percent: 120 });
  });

  it('flags a vault near budget while spending is ahead of the calendar', () => {
    expect(budgetInsight([{ vault: 'Main', monthlyBudget: 500, spent: 400 }], today)).toEqual({ kind: 'budgetNear', vault: 'Main', percent: 80 });
  });

  it('stays quiet at 80% late in the month, when that is the normal pace', () => {
    expect(budgetInsight([{ vault: 'Main', monthlyBudget: 500, spent: 400 }], new Date(2026, 5, 28))).toBeNull();
  });

  it('stays quiet below 80%', () => {
    expect(budgetInsight([{ vault: 'Main', monthlyBudget: 500, spent: 399 }], today)).toBeNull();
  });

  it('ignores vaults without a budget', () => {
    expect(
      budgetInsight(
        [
          { vault: 'Main', monthlyBudget: null, spent: 900 },
          { vault: 'Fun', monthlyBudget: 0, spent: 50 },
        ],
        today,
      ),
    ).toBeNull();
  });

  it('picks the vault furthest into its budget', () => {
    const vaults = [
      { vault: 'Fun', monthlyBudget: 100, spent: 90 },
      { vault: 'Main', monthlyBudget: 500, spent: 600 },
    ];
    expect(budgetInsight(vaults, today)).toEqual({ kind: 'budgetOver', vault: 'Main', percent: 120 });
  });

  it('returns nothing without vaults', () => {
    expect(budgetInsight([], today)).toBeNull();
  });
});

describe('paceInsight', () => {
  // June has 30 days.
  it('gives the day the income runs out at the current rate', () => {
    expect(paceInsight({ income: 1000, expense: 500 }, new Date(2026, 5, 10))).toEqual({ kind: 'pace', day: 20 });
  });

  it('stays quiet when the pace lasts the month', () => {
    expect(paceInsight({ income: 1000, expense: 300 }, new Date(2026, 5, 10))).toBeNull();
  });

  it('stays quiet in the first week', () => {
    expect(paceInsight({ income: 1000, expense: 900 }, new Date(2026, 5, 6))).toBeNull();
  });

  it('stays quiet with no income, no spending, or spending already past income', () => {
    expect(paceInsight({ income: 0, expense: 100 }, new Date(2026, 5, 10))).toBeNull();
    expect(paceInsight({ income: 1000, expense: 0 }, new Date(2026, 5, 10))).toBeNull();
    expect(paceInsight({ income: 1000, expense: 1000 }, new Date(2026, 5, 10))).toBeNull();
  });
});

describe('frequencyInsight', () => {
  it('flags the tag bought most often in the week', () => {
    expect(
      frequencyInsight([
        { tag: 'FOOD', total: 50, count: 5 },
        { tag: 'COFFEE', total: 30, count: 7 },
      ]),
    ).toEqual({ kind: 'frequent', tag: 'COFFEE', count: 7 });
  });

  it('stays quiet under 5 purchases', () => {
    expect(frequencyInsight([{ tag: 'FOOD', total: 50, count: 4 }])).toBeNull();
  });

  it('returns nothing without spending', () => {
    expect(frequencyInsight([])).toBeNull();
  });
});

describe('insightLines', () => {
  const samples: Record<keyof typeof INSIGHT_LINES, SpendingInsight> = {
    topTag: { kind: 'topTag', tag: 'FOOD', percent: 42 },
    tagUp: { kind: 'tagUp', tag: 'FOOD', percent: 42 },
    budgetNear: { kind: 'budgetNear', vault: 'FOOD', percent: 42 },
    budgetOver: { kind: 'budgetOver', vault: 'FOOD', percent: 142 },
    pace: { kind: 'pace', day: 42 },
    frequent: { kind: 'frequent', tag: 'FOOD', count: 42 },
  };

  it.each(Object.entries(samples))('fills every placeholder for %s', (kind, insight) => {
    const lines = insightLines(insight);
    expect(lines).toHaveLength(INSIGHT_LINES[kind as keyof typeof INSIGHT_LINES].length);
    for (const line of lines) {
      expect(line).toContain('42');
      expect(line).not.toMatch(/[{}]|undefined/);
    }
  });

  it('keeps special replacement characters in a name literal', () => {
    for (const line of insightLines({ kind: 'topTag', tag: "$&'", percent: 40 })) expect(line).toContain("$&'");
  });
});
