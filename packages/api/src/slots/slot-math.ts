// Pure slot calculation. No database and no Nest, so it can be unit-tested directly.
// Wall-clock rules (working hours, overrides) are in the hospital's timezone.
// Output instants are UTC Date objects.

export type Interval = { start: Date; end: Date };

// weekday: 0 = Sunday ... 6 = Saturday. Minutes are from local midnight.
export type WeeklyWindow = { weekday: number; startMinute: number; endMinute: number };

// Null start/end with unavailable = true means the whole day is closed.
export type DateException = {
  date: string;
  startMinute: number | null;
  endMinute: number | null;
  unavailable: boolean;
};

export type SlotInput = {
  timezone: string;
  from: string; // YYYY-MM-DD, inclusive, in the hospital timezone
  to: string; // YYYY-MM-DD, inclusive
  now: Date;
  durationMinutes: number;
  intervalMinutes: number;
  bufferMinutes: number;
  minNoticeMinutes: number;
  weekly: WeeklyWindow[];
  exceptions: DateException[];
  busy: Interval[];
};

const MIN_MS = 60_000;
const DAY_MS = 24 * 60 * MIN_MS;

export function isValidTimeZone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

// Offset of `timezone` from UTC at the given instant, in milliseconds (positive is ahead of UTC).
function offsetMs(instantMs: number, timezone: string): number {
  const base = Math.floor(instantMs / 1000) * 1000;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(base));
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const wallAsUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return wallAsUtc - base;
}

// Converts a wall-clock time on a calendar date in `timezone` to a UTC instant.
// Two passes so that the offset is read at the right side of a DST change.
export function zonedToUtc(date: string, minuteOfDay: number, timezone: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const wallAsUtc = Date.UTC(y, m - 1, d) + minuteOfDay * MIN_MS;
  const firstGuess = wallAsUtc - offsetMs(wallAsUtc, timezone);
  return new Date(wallAsUtc - offsetMs(firstGuess, timezone));
}

// ISO 8601 string with the offset of `timezone`, for example 2026-10-26T09:00:00-04:00.
export function formatInZone(instant: Date, timezone: string): string {
  const offset = offsetMs(instant.getTime(), timezone);
  const local = new Date(instant.getTime() + offset).toISOString().slice(0, 19);
  const sign = offset >= 0 ? '+' : '-';
  const abs = Math.abs(offset) / MIN_MS;
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${local}${sign}${hh}:${mm}`;
}

function weekdayOf(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) + days * DAY_MS).toISOString().slice(0, 10);
}

function subtractRange(
  [start, end]: [number, number],
  [blockStart, blockEnd]: [number, number],
): Array<[number, number]> {
  if (blockEnd <= start || blockStart >= end) return [[start, end]];
  const parts: Array<[number, number]> = [];
  if (blockStart > start) parts.push([start, blockStart]);
  if (blockEnd < end) parts.push([blockEnd, end]);
  return parts;
}

// Bookable windows for one date, as [startMinute, endMinute] pairs.
// A full-day closure removes everything. Partial hours replace the weekly hours.
// Partial unavailable ranges cut holes out of whatever windows remain.
function windowsFor(date: string, input: SlotInput): Array<[number, number]> {
  const dayExceptions = input.exceptions.filter((e) => e.date === date);
  if (dayExceptions.some((e) => e.unavailable && e.startMinute === null)) return [];

  const hoursOverrides = dayExceptions.filter(
    (e) => !e.unavailable && e.startMinute !== null && e.endMinute !== null,
  );
  let windows: Array<[number, number]> = hoursOverrides.length
    ? hoursOverrides.map((e) => [e.startMinute!, e.endMinute!] as [number, number])
    : input.weekly
        .filter((w) => w.weekday === weekdayOf(date))
        .map((w) => [w.startMinute, w.endMinute] as [number, number]);

  const blocks = dayExceptions.filter((e) => e.unavailable && e.startMinute !== null && e.endMinute !== null);
  for (const block of blocks) {
    windows = windows.flatMap((w) => subtractRange(w, [block.startMinute!, block.endMinute!]));
  }
  return windows;
}

// Open slots for a doctor across a date range. A slot is open when it fits inside a
// bookable window, starts after the minimum notice, and keeps `bufferMinutes` clear
// of every busy interval on both sides.
export function computeOpenSlots(input: SlotInput): Interval[] {
  if (input.intervalMinutes <= 0 || input.durationMinutes <= 0) {
    throw new Error('Slot interval and duration must be positive');
  }

  const durationMs = input.durationMinutes * MIN_MS;
  const bufferMs = input.bufferMinutes * MIN_MS;
  const earliestMs = input.now.getTime() + input.minNoticeMinutes * MIN_MS;
  const seen = new Set<number>();
  const slots: Interval[] = [];

  for (let date = input.from; date <= input.to; date = addDays(date, 1)) {
    for (const [windowStart, windowEnd] of windowsFor(date, input)) {
      for (let minute = windowStart; minute + input.durationMinutes <= windowEnd; minute += input.intervalMinutes) {
        const start = zonedToUtc(date, minute, input.timezone);
        const startMs = start.getTime();
        if (startMs < earliestMs || seen.has(startMs)) continue;

        const endMs = startMs + durationMs;
        const clashes = input.busy.some(
          (b) => startMs - bufferMs < b.end.getTime() && endMs + bufferMs > b.start.getTime(),
        );
        if (clashes) continue;

        seen.add(startMs);
        slots.push({ start, end: new Date(endMs) });
      }
    }
  }

  return slots.sort((a, b) => a.start.getTime() - b.start.getTime());
}
