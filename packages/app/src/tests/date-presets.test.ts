import { getDatePresets } from '../lib/date-presets';

describe('getDatePresets', () => {
  it('returns today and the 1st of next month', () => {
    expect(getDatePresets(new Date(2026, 11, 16))).toEqual([
      { label: 'TODAY', date: '2026-12-16' },
      { label: 'NEXT MONTH', date: '2027-01-01' },
    ]);
  });

  it('rolls the year over in December', () => {
    const [, nextMonth] = getDatePresets(new Date(2026, 11, 31));
    expect(nextMonth.date).toBe('2027-01-01');
  });
});
