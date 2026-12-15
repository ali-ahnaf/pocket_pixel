import { formatDayLabel } from '../lib/formatters';

describe('formatDayLabel', () => {
  const today = new Date(2026, 11, 16);

  it('labels today and yesterday', () => {
    expect(formatDayLabel('2026-12-16', today)).toBe('Today');
    expect(formatDayLabel('2026-12-15T10:00:00', today)).toBe('Yesterday');
  });

  it('labels yesterday across a month boundary', () => {
    expect(formatDayLabel('2026-11-30', new Date(2026, 11, 1))).toBe('Yesterday');
  });

  it('uses weekday, month and day for older dates', () => {
    expect(formatDayLabel('2026-12-14', today)).toBe('Mon Dec 14');
  });
});
