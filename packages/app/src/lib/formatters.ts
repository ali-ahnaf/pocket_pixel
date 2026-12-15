// Ported from packages/ui/src/lib/helpers/formatters.ts.
export function formatCurrency(amount: number): string {
  return `⛁ ${Math.abs(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Whole coins without a sign, for the stats page. */
export function formatCoins(amount: number): string {
  return `⛁ ${Math.abs(amount).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}

export function formatSignedCoins(amount: number): string {
  return `${amount < 0 ? '-' : '+'}${formatCoins(amount)}`;
}

export function formatDate(dateStr: string): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** Group heading for a YYYY-MM-DD day: "Today", "Yesterday", else "Mon Dec 14". */
export function formatDayLabel(dateStr: string, today: Date = new Date()): string {
  const day = dateStr.slice(0, 10);
  if (day === toIsoDate(today)) return 'Today';
  if (day === toIsoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1))) return 'Yesterday';
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).replace(',', '');
}

export function formatTime(dateStr: string): string {
  return new Date(dateStr).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
}

/** Local YYYY-MM-DD, the format date fields in the shared DTOs use. */
export function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
