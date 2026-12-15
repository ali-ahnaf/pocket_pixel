import type { TagDto } from '@expense-tracker/shared';
import { monthlyAmount, monthlyTotals, sortTagsByUsage } from '../lib/profile';

describe('monthlyAmount', () => {
  it('scales each interval to one month', () => {
    expect(monthlyAmount({ amount: 10, interval: 'daily' })).toBe(300);
    expect(monthlyAmount({ amount: 12, interval: 'weekly' })).toBeCloseTo(52);
    expect(monthlyAmount({ amount: 45, interval: 'monthly' })).toBe(45);
    expect(monthlyAmount({ amount: 600, interval: 'yearly' })).toBe(50);
  });
});

describe('monthlyTotals', () => {
  it('splits income from expense and ignores transfers', () => {
    const totals = monthlyTotals([
      { amount: 1200, interval: 'monthly', type: 'expense' },
      { amount: 600, interval: 'yearly', type: 'expense' },
      { amount: 3600, interval: 'monthly', type: 'income' },
      { amount: 99, interval: 'monthly', type: 'transfer' },
    ]);
    expect(totals).toEqual({ income: 3600, expense: 1250 });
  });

  it('is zero without quests', () => {
    expect(monthlyTotals([])).toEqual({ income: 0, expense: 0 });
  });
});

describe('sortTagsByUsage', () => {
  const tag = (id: string, name: string): TagDto => ({ id, userId: 'u', name, icon: null, backgroundColor: null });

  it('puts the most used first and breaks ties by name', () => {
    const tags = [tag('a', 'Zed'), tag('b', 'Bills'), tag('c', 'Food'), tag('d', 'Gifts')];
    const sorted = sortTagsByUsage(tags, { a: 5, b: 9, c: 5 });
    expect(sorted.map((t) => t.name)).toEqual(['Bills', 'Food', 'Zed', 'Gifts']);
  });

  it('does not mutate the input', () => {
    const tags = [tag('a', 'B'), tag('b', 'A')];
    sortTagsByUsage(tags, {});
    expect(tags.map((t) => t.id)).toEqual(['a', 'b']);
  });
});
