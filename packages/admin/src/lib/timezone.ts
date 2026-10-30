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
