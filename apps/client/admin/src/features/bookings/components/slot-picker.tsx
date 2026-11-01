import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getErrorMessage } from '@/lib/errors';
import { timezoneLabel } from '@/lib/timezone';
import { useDoctorSlotsQuery, useMeQuery } from '@/services/api';

// Today's date as YYYY-MM-DD on the viewer's calendar, the format the slots endpoint takes.
const todayDate = () => new Date().toLocaleDateString('en-CA');

// Pick a day, then one of its open slots. The times are shown in the hospital's timezone, which is what the
// availability is computed in.
export function SlotPicker({
  doctorId,
  value,
  onChange,
}: {
  doctorId: string;
  value: string | null;
  onChange: (slot: { startUtc: string; endUtc: string }) => void;
}) {
  const [date, setDate] = useState(todayDate);
  const { data, isFetching, error } = useDoctorSlotsQuery({ doctorId, from: date, to: date }, { skip: !doctorId || !date });
  // Times show in the signed-in person's own timezone. The day and the availability stay in the hospital's timezone.
  const { data: me } = useMeQuery();
  const zone = me?.timezone ?? data?.hospitalTimezone ?? 'UTC';

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label htmlFor="slot-date">Day</Label>
        <Input id="slot-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-48" />
      </div>

      {!doctorId && <p className="text-sm text-muted-foreground">Choose a doctor to see open times.</p>}
      {error && <p className="text-sm text-destructive">{getErrorMessage(error)}</p>}
      {doctorId && !error && (
        <div className="space-y-2">
          {data && <p className="text-xs text-muted-foreground">Times in {timezoneLabel(zone)}</p>}
          {isFetching && <p className="text-sm text-muted-foreground">Loading open times...</p>}
          {!isFetching && data && data.slots.length === 0 && (
            <p className="text-sm text-muted-foreground">No open times on this day. Try another day.</p>
          )}
          {!isFetching && data && data.slots.length > 0 && (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {data.slots.map((slot) => {
                const selected = value === slot.startUtc;
                return (
                  <Button
                    key={slot.startUtc}
                    type="button"
                    size="sm"
                    variant={selected ? 'default' : 'outline'}
                    aria-pressed={selected}
                    onClick={() => onChange(slot)}
                  >
                    {new Date(slot.startUtc).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', timeZone: zone })}
                  </Button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
