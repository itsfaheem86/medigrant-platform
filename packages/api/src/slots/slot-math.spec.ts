import { computeOpenSlots, formatInZone, isValidTimeZone, SlotInput, zonedToUtc } from './slot-math';

const NY = 'America/New_York';
const COLOMBO = 'Asia/Colombo';

// Weekday numbers: 0 = Sunday ... 6 = Saturday.
// 2026-10-26 is a Monday. DST ends in New York on 2026-11-01, so Oct 31 is EDT and Nov 2 is EST.
function baseInput(overrides: Partial<SlotInput>): SlotInput {
  return {
    timezone: NY,
    from: '2026-10-26',
    to: '2026-10-26',
    now: new Date('2026-10-01T00:00:00Z'),
    durationMinutes: 30,
    intervalMinutes: 30,
    bufferMinutes: 0,
    minNoticeMinutes: 0,
    weekly: [{ weekday: 1, startMinute: 9 * 60, endMinute: 10 * 60 }],
    exceptions: [],
    busy: [],
    ...overrides,
  };
}

const starts = (slots: { start: Date }[]) => slots.map((s) => s.start.toISOString());

describe('zonedToUtc', () => {
  it('uses the summer offset before DST ends', () => {
    // 09:00 EDT (UTC-4) is 13:00 UTC
    expect(zonedToUtc('2026-10-31', 9 * 60, NY).toISOString()).toBe('2026-10-31T13:00:00.000Z');
  });

  it('uses the winter offset after DST ends', () => {
    // 09:00 EST (UTC-5) is 14:00 UTC
    expect(zonedToUtc('2026-11-02', 9 * 60, NY).toISOString()).toBe('2026-11-02T14:00:00.000Z');
  });
});

describe('formatInZone', () => {
  it('formats the instant in the viewer timezone with its offset', () => {
    const instant = new Date('2026-10-26T13:00:00Z');
    expect(formatInZone(instant, NY)).toBe('2026-10-26T09:00:00-04:00');
    expect(formatInZone(instant, COLOMBO)).toBe('2026-10-26T18:30:00+05:30');
  });
});

describe('isValidTimeZone', () => {
  it('accepts IANA names and rejects unknown ones', () => {
    expect(isValidTimeZone(NY)).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
  });
});

describe('computeOpenSlots', () => {
  it('splits a 9 to 10 window into two 30 minute slots, in UTC', () => {
    const slots = computeOpenSlots(baseInput({}));
    expect(starts(slots)).toEqual(['2026-10-26T13:00:00.000Z', '2026-10-26T13:30:00.000Z']);
  });

  it('keeps wall-clock hours stable across the DST change', () => {
    const slots = computeOpenSlots(
      baseInput({
        from: '2026-10-31',
        to: '2026-11-02',
        weekly: [
          { weekday: 6, startMinute: 9 * 60, endMinute: 9 * 60 + 30 },
          { weekday: 1, startMinute: 9 * 60, endMinute: 9 * 60 + 30 },
        ],
      }),
    );
    expect(starts(slots)).toEqual(['2026-10-31T13:00:00.000Z', '2026-11-02T14:00:00.000Z']);
  });

  it('keeps the buffer clear of busy time on both sides', () => {
    // Busy 10:00 to 10:30 local (14:00 to 14:30 UTC). Buffer 15 minutes.
    const busy = [{ start: new Date('2026-10-26T14:00:00Z'), end: new Date('2026-10-26T14:30:00Z') }];
    const slots = computeOpenSlots(
      baseInput({
        weekly: [{ weekday: 1, startMinute: 9 * 60, endMinute: 12 * 60 }],
        bufferMinutes: 15,
        busy,
      }),
    );
    // 09:00 fits (ends 09:30, buffer reaches 09:45). 09:30 clashes (buffer reaches 10:15).
    // 10:00 and 10:30 clash. 11:00 and 11:30 fit.
    expect(starts(slots)).toEqual([
      '2026-10-26T13:00:00.000Z',
      '2026-10-26T15:00:00.000Z',
      '2026-10-26T15:30:00.000Z',
    ]);
  });

  it('drops slots that start inside the minimum notice period', () => {
    // Now is 08:15 local. With 60 minutes notice the earliest start is 09:15, so 09:00 is dropped.
    const slots = computeOpenSlots(
      baseInput({
        weekly: [{ weekday: 1, startMinute: 9 * 60, endMinute: 10 * 60 }],
        now: new Date('2026-10-26T12:15:00Z'),
        minNoticeMinutes: 60,
      }),
    );
    expect(starts(slots)).toEqual(['2026-10-26T13:30:00.000Z']);
  });

  it('closes the whole day when a full-day exception is set', () => {
    const slots = computeOpenSlots(
      baseInput({ exceptions: [{ date: '2026-10-26', startMinute: null, endMinute: null, unavailable: true }] }),
    );
    expect(slots).toEqual([]);
  });

  it('uses override hours instead of the weekly hours', () => {
    const slots = computeOpenSlots(
      baseInput({
        exceptions: [{ date: '2026-10-26', startMinute: 10 * 60, endMinute: 10 * 60 + 30, unavailable: false }],
      }),
    );
    expect(starts(slots)).toEqual(['2026-10-26T14:00:00.000Z']);
  });

  it('cuts a partial unavailable range out of the weekly hours', () => {
    const slots = computeOpenSlots(
      baseInput({
        exceptions: [{ date: '2026-10-26', startMinute: 9 * 60, endMinute: 9 * 60 + 30, unavailable: true }],
      }),
    );
    expect(starts(slots)).toEqual(['2026-10-26T13:30:00.000Z']);
  });

  it('rejects a zero or negative slot interval instead of looping forever', () => {
    expect(() => computeOpenSlots(baseInput({ intervalMinutes: 0 }))).toThrow();
  });
});
