// Times are kept in the hospital's timezone, so the admin shows them in that zone, not the viewer's.

// Timezone name with its short abbreviation for a date, for example "America/New_York (EDT)".
export function timezoneLabel(timezone: string, at: Date = new Date()): string {
  const part = new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'short' })
    .formatToParts(at)
    .find((p) => p.type === 'timeZoneName');
  return part ? `${timezone} (${part.value})` : timezone;
}

// The viewer's own timezone, used only when the hospital's is not known yet.
export function browserTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

// Every IANA timezone the browser knows, for pickers. Falls back to the viewer's zone where the list is unavailable.
export function allTimezones(): string[] {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return [browserTimezone()];
  }
}

// Offset from UTC right now, such as "GMT+5:30". Shown in pickers so a zone can be searched by its offset too.
export function timezoneOffset(timezone: string, at: Date = new Date()): string {
  const part = new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'shortOffset' })
    .formatToParts(at)
    .find((p) => p.type === 'timeZoneName');
  return part?.value ?? '';
}

// Minutes east of UTC for an offset such as "GMT-4" or "GMT+5:30". Negative for zones west of UTC.
export function offsetMinutes(offset: string): number {
  const match = /GMT([+-]?)(\d{1,2})(?::(\d{2}))?/.exec(offset);
  if (!match) return 0;
  const total = Number(match[2]) * 60 + Number(match[3] ?? 0);
  return match[1] === '-' ? -total : total;
}

// Other ways people write an offset, so "5.30", "+5.30" or "GMT+0530" all find a zone shown as "GMT+5:30".
// Returns a space-separated string for the picker's search text.
export function offsetSearchTerms(offset: string): string {
  const match = /GMT([+-]?)(\d{1,2})(?::(\d{2}))?/.exec(offset);
  if (!match) return 'GMT UTC 0 +0';
  const sign = match[1] || '+';
  const hours = match[2];
  const minutes = match[3] ?? '00';
  const padded = hours.padStart(2, '0');
  return [
    `GMT${sign}${hours}:${minutes}`,
    `GMT${sign}${hours}.${minutes}`,
    `UTC${sign}${hours}:${minutes}`,
    `${sign}${hours}:${minutes}`,
    `${sign}${hours}.${minutes}`,
    `${sign}${padded}${minutes}`,
    `${sign}${padded}:${minutes}`,
    `${hours}:${minutes}`,
    `${hours}.${minutes}`,
    `${padded}${minutes}`,
  ].join(' ');
}
