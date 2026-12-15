import { toIsoDate } from './formatters';

export interface DatePreset {
  label: string;
  /** YYYY-MM-DD */
  date: string;
}

/** Quick dates for the log sheet. Next month is its 1st, as the sheet does when another month is on screen. */
export function getDatePresets(today: Date = new Date()): DatePreset[] {
  const year = today.getFullYear();
  const month = today.getMonth();
  return [
    { label: 'TODAY', date: toIsoDate(today) },
    { label: 'NEXT MONTH', date: toIsoDate(new Date(year, month + 1, 1)) },
  ];
}
