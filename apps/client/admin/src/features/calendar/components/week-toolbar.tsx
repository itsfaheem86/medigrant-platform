import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { timezoneLabel } from '@/lib/timezone';
import { addDays, formatDay, startOfWeek, todayKey } from '@/features/calendar/week-utils';

// Moves the calendar a week at a time, or back to the current week. Shows the timezone the times are in.
export function WeekToolbar({
  weekStart,
  timezone,
  onChange,
}: {
  weekStart: string;
  timezone: string;
  onChange: (next: string) => void;
}) {
  const end = addDays(weekStart, 6);
  const label = `${formatDay(weekStart, { day: 'numeric', month: 'short' })} – ${formatDay(end, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })}`;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Previous week" onClick={() => onChange(addDays(weekStart, -7))}>
          <ChevronLeft />
        </Button>
        <Button variant="outline" onClick={() => onChange(startOfWeek(todayKey(timezone)))}>
          Today
        </Button>
        <Button variant="outline" size="icon" aria-label="Next week" onClick={() => onChange(addDays(weekStart, 7))}>
          <ChevronRight />
        </Button>
      </div>
      <div className="text-right">
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-muted-foreground">Times in {timezoneLabel(timezone)}</p>
      </div>
    </div>
  );
}
