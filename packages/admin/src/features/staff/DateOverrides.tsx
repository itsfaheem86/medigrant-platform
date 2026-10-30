import { CalendarOff, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { getErrorMessage } from '@/lib/errors';
import { DoctorDetail, useAddDateOverrideMutation, useDeleteDateOverrideMutation } from '@/services/api';

type Override = DoctorDetail['dateOverrides'][number];

const toHHMM = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const toMinutes = (value: string) => {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
};

// The API returns the date as an ISO timestamp at midnight UTC. Read the calendar day from it directly, so
// no timezone shifts the day.
const dayOf = (iso: string) => iso.slice(0, 10);
const labelOf = (iso: string) =>
  new Date(`${dayOf(iso)}T00:00:00Z`).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

// Closed days and special hours for one doctor. A change here replaces the weekly hours for that day only.
// It sits outside the settings form, so its buttons never submit the schedule.
export function DateOverrides({ doctorId, overrides }: { doctorId: string; overrides: Override[] }) {
  const [addOverride, addState] = useAddDateOverrideMutation();
  const [deleteOverride] = useDeleteDateOverrideMutation();
  const [date, setDate] = useState('');
  const [closed, setClosed] = useState(true);
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('12:00');

  const sorted = [...overrides].sort((a, b) => dayOf(a.date).localeCompare(dayOf(b.date)));

  async function onAdd() {
    if (!date) {
      toast.error('Pick a date');
      return;
    }
    if (!closed && toMinutes(start) >= toMinutes(end)) {
      toast.error('The special hours must end after they start');
      return;
    }
    try {
      await addOverride({
        doctorId,
        date,
        unavailable: closed,
        startMinute: closed ? undefined : toMinutes(start),
        endMinute: closed ? undefined : toMinutes(end),
      }).unwrap();
      toast.success('Date saved');
      setDate('');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  async function onDelete(id: string) {
    try {
      await deleteOverride(id).unwrap();
      toast.success('Date removed');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Date exceptions</CardTitle>
        <CardDescription>Close a day, or set different hours for one date. These override the weekly hours. Hours are in the hospital timezone.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="override-date">Date</Label>
            <Input id="override-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="flex items-end gap-2 pb-1">
            <Switch id="override-closed" checked={closed} onCheckedChange={setClosed} />
            <Label htmlFor="override-closed">Closed all day</Label>
          </div>
          {!closed && (
            <>
              <div className="space-y-2">
                <Label htmlFor="override-start">From</Label>
                <Input id="override-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="override-end">To</Label>
                <Input id="override-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
              </div>
            </>
          )}
        </div>
        <div className="flex justify-end">
          <Button type="button" onClick={onAdd} disabled={addState.isLoading}>
            {addState.isLoading ? 'Saving...' : 'Add date'}
          </Button>
        </div>

        {sorted.length === 0 ? (
          <p className="rounded-md border border-dashed py-6 text-center text-sm text-muted-foreground">No date exceptions.</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {sorted.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <div className="flex items-center gap-3">
                  <CalendarOff className="size-4 text-muted-foreground" />
                  <div>
                    <p className="font-medium">{labelOf(o.date)}</p>
                    <p className="text-muted-foreground">
                      {o.unavailable || o.startMinute === null || o.endMinute === null
                        ? 'Closed all day'
                        : `${toHHMM(o.startMinute)} to ${toHHMM(o.endMinute)}`}
                    </p>
                  </div>
                </div>
                <Button type="button" variant="ghost" size="icon" onClick={() => onDelete(o.id)} aria-label="Remove date">
                  <Trash2 className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
