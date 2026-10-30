// Week and time helpers for the calendar. Weeks start on Monday. Days are YYYY-MM-DD strings on the hospital's
// calendar, and times are read in the hospital's timezone, so the grid matches the working hours.

export const FIRST_HOUR = 7;
export const LAST_HOUR = 21;
// The grid spans FIRST_HOUR to LAST_HOUR and scales to the window height, so positions are percentages.
export const TOTAL_MINUTES = (LAST_HOUR - FIRST_HOUR) * 60;

// Where a time sits in the grid, as a percentage from the top.
export function percentOfDay(minutes: number): number {
  return ((minutes - FIRST_HOUR * 60) / TOTAL_MINUTES) * 100;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

// Wall-clock parts of an instant in a timezone, keyed by part name.
function partsIn(date: Date, timezone: string): Record<string, string> {
  let formatter = formatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(timezone, formatter);
  }
  return Object.fromEntries(formatter.formatToParts(date).map((p) => [p.type, p.value]));
}

// YYYY-MM-DD of an instant, on the calendar in `timezone`.
export function dateKeyIn(date: Date, timezone: string): string {
  const p = partsIn(date, timezone);
  return `${p.year}-${p.month}-${p.day}`;
}

// Minutes after midnight of an instant, in `timezone`.
export function minutesIntoDayIn(date: Date, timezone: string): number {
  const p = partsIn(date, timezone);
  return Number(p.hour) * 60 + Number(p.minute);
}

export function todayKey(timezone: string): string {
  return dateKeyIn(new Date(), timezone);
}

// Date arithmetic on YYYY-MM-DD strings. UTC is used so daylight saving never moves a day.
export function addDays(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

// Monday of the week that contains `key`.
export function startOfWeek(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDays(key, -((dayOfWeek + 6) % 7));
}

export function weekDays(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

// Formats a YYYY-MM-DD day, such as a column heading. Done in UTC so the label does not depend on the viewer.
export function formatDay(key: string, options: Intl.DateTimeFormatOptions): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, { ...options, timeZone: 'UTC' });
}
