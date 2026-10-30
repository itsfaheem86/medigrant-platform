import { BookingRow } from '@/services/api';
import { BookingBlock } from '@/features/calendar/components/booking-block';
import { FIRST_HOUR, LAST_HOUR, dateKeyIn, minutesIntoDayIn, percentOfDay } from '@/features/calendar/week-utils';

// One day of the week: hour lines, plus the bookings that start on that day in the hospital's timezone.
// Fills its parent's height.
export function DayColumn({
  day,
  timezone,
  bookings,
  onSelect,
  now,
}: {
  day: string;
  timezone: string;
  bookings: BookingRow[];
  onSelect: (booking: BookingRow) => void;
  now: Date;
}) {
  const hours = LAST_HOUR - FIRST_HOUR;
  const todays = bookings.filter((b) => dateKeyIn(new Date(b.startUtc), timezone) === day);

  // The current-time line appears only in today's column, and only while the time is inside the visible hours.
  const isToday = dateKeyIn(now, timezone) === day;
  const nowPercent = percentOfDay(minutesIntoDayIn(now, timezone));
  const showNow = isToday && nowPercent >= 0 && nowPercent <= 100;

  return (
    <div className="relative h-full border-l">
      {Array.from({ length: hours }, (_, i) => (
        <div key={i} className="absolute inset-x-0 border-t border-dashed" style={{ top: `${(i / hours) * 100}%` }} />
      ))}
      {showNow && (
        <div className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: `${nowPercent}%` }} aria-label="Current time">
          <span className="-ml-[5px] size-2.5 rounded-full bg-rose-500" />
          <span className="h-px flex-1 bg-rose-500" />
        </div>
      )}
      {todays.map((booking) => {
        const top = Math.max(0, percentOfDay(minutesIntoDayIn(new Date(booking.startUtc), timezone)));
        const bottom = Math.min(100, percentOfDay(minutesIntoDayIn(new Date(booking.endUtc), timezone)));
        if (bottom <= top) return null;
        return (
          <BookingBlock
            key={booking.id}
            booking={booking}
            timezone={timezone}
            top={`${top}%`}
            height={`max(${bottom - top}%, 2.75rem)`}
            onSelect={onSelect}
          />
        );
      })}
    </div>
  );
}
