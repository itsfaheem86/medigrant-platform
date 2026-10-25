'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { CalendarCheck, ChevronDown, Clock } from 'lucide-react';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { API_URL } from '@/lib/api';
import { useBookingDraft } from '@/lib/booking-draft';

type Slot = { startUtc: string; endUtc: string; localStart: string };

const schema = z.object({
  patientName: z.string().trim().min(2, 'Enter your full name').max(120),
  patientEmail: z.email('Enter a valid email'),
  patientPhone: z.string().trim().max(30).optional(),
  reason: z.string().trim().max(500).optional(),
});
type FormValues = z.infer<typeof schema>;

function localDateString(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Choose a time and book. Times are listed in the viewer's timezone, and the clinic's timezone is shown too.
export function BookingPanel({
  doctorId,
  durationMinutes,
  hospitalTimezone,
}: {
  doctorId: string;
  durationMinutes: number;
  hospitalTimezone: string;
}) {
  const viewerTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [date, setDate] = useState(() => localDateString(new Date()));
  const [dayOpen, setDayOpen] = useState(false);
  // Clinic days with at least one open slot. null while loading, so every day stays disabled.
  const [availableDates, setAvailableDates] = useState<Set<string> | null>(null);
  // date is a YYYY-MM-DD string; build a local Date from its parts so it never shifts by timezone.
  const [y, m, d] = date.split('-').map(Number);
  const selectedDay = new Date(y, m - 1, d);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [result, setResult] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const draft = useBookingDraft();

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { patientName: '', patientEmail: '', patientPhone: '', reason: '' },
  });

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_URL}/patient/doctors/${doctorId}/availability`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((body: { dates: string[] }) => {
        if (cancelled) return;
        const set = new Set(body.dates);
        setAvailableDates(set);
        // Open on the first bookable day if the default day has no times.
        setDate((current) => (set.has(current) || set.size === 0 ? current : [...set][0]));
      })
      .catch(() => {
        if (!cancelled) setAvailableDates(new Set());
      });
    return () => {
      cancelled = true;
    };
  }, [doctorId]);

  useEffect(() => {
    let cancelled = false;
    setSlots(null);
    setLoadError(null);
    fetch(
      `${API_URL}/patient/doctors/${doctorId}/slots?from=${date}&to=${date}&timezone=${encodeURIComponent(viewerTimezone)}`,
      { cache: 'no-store' },
    )
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.message ?? 'Could not load times');
        return body as { slots: Slot[] };
      })
      .then((body) => {
        if (!cancelled) setSlots(body.slots);
      })
      .catch((err: Error) => {
        if (!cancelled) setLoadError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [doctorId, date, viewerTimezone, reloadKey]);

  async function onSubmit(values: FormValues) {
    if (!draft.startUtc) {
      setResult({ kind: 'error', text: 'Pick a time first.' });
      return;
    }
    setResult(null);
    const res = await fetch(`${API_URL}/patient/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        doctorId,
        startUtc: draft.startUtc,
        patientName: values.patientName,
        patientEmail: values.patientEmail,
        patientPhone: values.patientPhone || undefined,
        reason: values.reason || undefined,
      }),
    });
    const body = await res.json().catch(() => ({}));

    if (res.ok) {
      setResult({ kind: 'ok', text: `Booked for ${draft.localLabel}. A confirmation will go to ${values.patientEmail}.` });
      draft.clear();
      form.reset();
      setReloadKey((k) => k + 1);
      return;
    }
    // 409 means someone else booked the slot first. Reload the list so the patient can pick another.
    setResult({ kind: 'error', text: body.message ?? 'Booking failed. Please try again.' });
    if (res.status === 409) {
      draft.clear();
      setReloadKey((k) => k + 1);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Book an appointment</CardTitle>
        <CardDescription>
          {durationMinutes} minute appointments. Times shown in {viewerTimezone}; the clinic is on {hospitalTimezone}.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-sm font-medium">
              <CalendarCheck className="size-4" /> Day
            </span>
            <Popover open={dayOpen} onOpenChange={setDayOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" className="w-52 justify-between font-normal">
                  {selectedDay.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
                  <ChevronDown className="size-4 opacity-60" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="end">
                <Calendar
                  mode="single"
                  selected={selectedDay}
                  defaultMonth={selectedDay}
                  disabled={(day) => !availableDates?.has(localDateString(day))}
                  onSelect={(day) => {
                    if (!day) return;
                    draft.clear();
                    setDate(localDateString(day));
                    setDayOpen(false);
                  }}
                />
              </PopoverContent>
            </Popover>
          </div>

          {loadError && <p className="text-sm text-destructive">{loadError}</p>}
          {!slots && !loadError && (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-9" />
              ))}
            </div>
          )}
          {slots && slots.length === 0 && (
            <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">
              No times left on this day. Try another date.
            </p>
          )}
          {slots && slots.length > 0 && (
            <div className="grid max-h-56 grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
              {slots.map((s) => {
                const label = new Date(s.startUtc).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                const selected = draft.startUtc === s.startUtc;
                return (
                  <Button
                    key={s.startUtc}
                    type="button"
                    variant={selected ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => draft.select(s.startUtc, `${date} ${label}`)}
                    className="gap-1"
                  >
                    <Clock className="size-3 opacity-60" />
                    {label}
                  </Button>
                );
              })}
            </div>
          )}
        </div>

        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="patientName">Full name</Label>
            <Input id="patientName" autoComplete="name" {...form.register('patientName')} />
            {form.formState.errors.patientName && (
              <p className="text-xs text-destructive">{form.formState.errors.patientName.message}</p>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="patientEmail">Email</Label>
              <Input id="patientEmail" type="email" autoComplete="email" {...form.register('patientEmail')} />
              {form.formState.errors.patientEmail && (
                <p className="text-xs text-destructive">{form.formState.errors.patientEmail.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="patientPhone">Phone (optional)</Label>
              <Input id="patientPhone" type="tel" autoComplete="tel" {...form.register('patientPhone')} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="reason">Reason for visit (optional)</Label>
            <Textarea id="reason" rows={2} {...form.register('reason')} />
          </div>

          <div className="flex items-center justify-between gap-3 rounded-md bg-muted/50 px-3 py-2 text-sm">
            <span className="text-muted-foreground">
              {draft.localLabel ? `Selected: ${draft.localLabel}` : 'No time selected yet'}
            </span>
          </div>

          <Button type="submit" className="w-full" disabled={form.formState.isSubmitting || !draft.startUtc}>
            {form.formState.isSubmitting ? 'Booking...' : 'Book appointment'}
          </Button>
        </form>

        {result && (
          <p className={result.kind === 'ok' ? 'text-sm text-emerald-700' : 'text-sm text-destructive'} role="status">
            {result.text}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
