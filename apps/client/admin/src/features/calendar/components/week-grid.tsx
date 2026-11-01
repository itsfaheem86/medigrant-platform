import { useEffect, useState } from 'react';
import { BookingRow } from '@/services/api';
import { DayColumn } from '@/features/calendar/components/day-column';
import { FIRST_HOUR, LAST_HOUR, formatDay, todayKey } from '@/features/calendar/week-utils';

// Seven day columns with hour labels down the left side. The grid fills the window below the toolbar, so the whole
// day fits on screen. Only the week is scrolled sideways on small screens.
export function WeekGrid({
  days,
  timezone,
  bookings,
  onSelect,
}: {
  days: string[];
  timezone: string;
  bookings: BookingRow[];
  onSelect: (booking: BookingRow) => void;
}) {
  const today = todayKey(timezone);
  const hours = LAST_HOUR - FIRST_HOUR;
  // The current-time line moves once a minute, like the one in Google Calendar.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const columns = { gridTemplateColumns: '56px repeat(7, minmax(0, 1fr))' };

  return (
    <div className="flex h-[calc(100svh-17rem)] min-h-[360px] flex-col overflow-x-auto rounded-xl border bg-card">
      <div className="grid min-w-[840px] shrink-0 border-b" style={columns}>
        <div />
        {days.map((day) => {
          const isToday = day === today;
          return (
            <div key={day} className="border-l px-2 py-2 text-center">
              <div className="text-xs uppercase text-muted-foreground">{formatDay(day, { weekday: 'short' })}</div>
              <div className={`mx-auto mt-0.5 flex size-8 items-center justify-center rounded-full text-sm font-semibold ${isToday ? 'bg-primary text-primary-foreground' : ''}`}>
                {Number(day.slice(8))}
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid min-h-0 min-w-[840px] flex-1" style={columns}>
        <div className="relative">
          {Array.from({ length: hours }, (_, i) => (
            <div key={i} className="absolute right-2 -translate-y-2 text-[11px] text-muted-foreground" style={{ top: `${(i / hours) * 100}%` }}>
              {String(FIRST_HOUR + i).padStart(2, '0')}:00
            </div>
          ))}
        </div>
        {days.map((day) => (
          <DayColumn key={day} day={day} timezone={timezone} bookings={bookings} onSelect={onSelect} now={now} />
        ))}
      </div>
    </div>
  );
}
