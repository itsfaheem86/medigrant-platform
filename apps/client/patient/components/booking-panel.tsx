'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, CalendarCheck, ChevronDown, Clock } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { VisitOption } from '@/features/booking/components/visit-option';
import { usePatientMe } from '@/features/account/hooks/use-patient';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { BookingError } from '@/features/booking/api';
import { useBookingDraft } from '@/features/booking/hooks/use-booking-draft';
import { useCreateBooking } from '@/features/booking/hooks/use-create-booking';
import { useDaySlots } from '@/features/booking/hooks/use-day-slots';
import { Required } from '@/features/booking/components/required-mark';

const schema = z.object({
  patientName: z.string().trim().min(2, 'Enter your full name').max(120),
  patientEmail: z.email('Enter a valid email'),
  patientPhone: z.string().trim().max(30).optional(),
  reason: z.string().trim().max(500).optional(),
  visitType: z.enum(['in_person', 'video']),
});
type FormValues = z.infer<typeof schema>;

function localDateString(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Choose a day, choose a time, and book. Only days with open slots can be picked.
// On success the patient is sent to the full confirmation page. Errors stay on the form.
export function BookingPanel({
  doctorId,
  doctorSlug,
  durationMinutes,
  offersInPerson,
  offersVideo,
  hospitalTimezone,
  availableDates,
}: {
  doctorId: string;
  doctorSlug: string;
  durationMinutes: number;
  offersInPerson: boolean;
  offersVideo: boolean;
  hospitalTimezone: string;
  availableDates: string[];
}) {
  const router = useRouter();
  const viewerTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const available = useMemo(() => new Set(availableDates), [availableDates]);
  const [date, setDate] = useState(() => availableDates[0] ?? localDateString(new Date()));
  const [dayOpen, setDayOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const draft = useBookingDraft();

  // date is a YYYY-MM-DD string; build a local Date from its parts so it never shifts by timezone.
  const [y, m, d] = date.split('-').map(Number);
  const selectedDay = new Date(y, m - 1, d);

  const slots = useDaySlots({
    doctorSlug,
    day: date,
    timezone: viewerTimezone,
    enabled: available.has(date),
  });
  const booking = useCreateBooking(doctorSlug);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { patientName: '', patientEmail: '', patientPhone: '', reason: '', visitType: offersInPerson ? 'in_person' : 'video' },
  });

  // Signed-in patients: fill in their details, but never overwrite anything already typed.
  const patient = usePatientMe();
  useEffect(() => {
    const me = patient.data;
    if (!me) return;
    if (!form.getValues('patientName')) form.setValue('patientName', me.name);
    if (!form.getValues('patientEmail')) form.setValue('patientEmail', me.email);
    if (!form.getValues('patientPhone') && me.phone) form.setValue('patientPhone', me.phone);
  }, [patient.data, form]);

  function onSubmit(values: FormValues) {
    if (!draft.startUtc) {
      setError('Pick a time from the list above before booking.');
      return;
    }
    setError(null);
    booking.mutate(
      {
        doctorId,
        startUtc: draft.startUtc,
        patientName: values.patientName,
        patientEmail: values.patientEmail,
        patientPhone: values.patientPhone || undefined,
        reason: values.reason || undefined,
        visitType: values.visitType,
        timezone: viewerTimezone,
      },
      {
        onSuccess: (created) => {
          draft.clear();
          form.reset();
          // The confirmation page reads the booking by its id. No patient details go in the URL. The receipt token
          // lets the guest download a receipt later, so it is kept with the id.
          router.push(`/booking/confirmed?ref=${encodeURIComponent(created.id)}&t=${encodeURIComponent(created.receiptToken)}`);
        },
        onError: (err) => {
          // Stay on the form and show the message here. A taken slot also clears the selection.
          setError(err.message);
          if (err instanceof BookingError && err.status === 409) draft.clear();
        },
      },
    );
  }

  const daySlots = slots.data;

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
              <CalendarCheck className="size-4" /> Day<Required />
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
                  disabled={(day) => !available.has(localDateString(day))}
                  onSelect={(picked) => {
                    if (!picked) return;
                    draft.clear();
                    setError(null);
                    setDate(localDateString(picked));
                    setDayOpen(false);
                  }}
                />
              </PopoverContent>
            </Popover>
          </div>

          {availableDates.length === 0 && (
            <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">
              No open times in the next month. Ask the booking assistant for help.
            </p>
          )}

          {slots.isError && <p className="text-sm text-destructive">{slots.error.message}</p>}
          {slots.isPending && available.has(date) && (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-9" />
              ))}
            </div>
          )}
          {daySlots && daySlots.length === 0 && (
            <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">
              No times left on this day. Try another date.
            </p>
          )}
          {daySlots && daySlots.length > 0 && (
            <div className="grid max-h-56 grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
              {daySlots.map((s) => {
                const label = new Date(s.startUtc).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                const selected = draft.startUtc === s.startUtc;
                return (
                  <Button
                    key={s.startUtc}
                    type="button"
                    variant={selected ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => {
                      setError(null);
                      draft.select(s.startUtc, `${date} ${label}`);
                    }}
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
            <Label htmlFor="patientName">
              Full name<Required />
            </Label>
            <Input id="patientName" autoComplete="name" aria-required="true" {...form.register('patientName')} />
            {form.formState.errors.patientName && (
              <p className="text-xs text-destructive">{form.formState.errors.patientName.message}</p>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="patientEmail">
                Email<Required />
              </Label>
              <Input id="patientEmail" type="email" autoComplete="email" aria-required="true" {...form.register('patientEmail')} />
              {form.formState.errors.patientEmail && (
                <p className="text-xs text-destructive">{form.formState.errors.patientEmail.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="patientPhone">Phone</Label>
              <Input id="patientPhone" type="tel" autoComplete="tel" {...form.register('patientPhone')} />
            </div>
          </div>
          {offersInPerson && offersVideo ? (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Visit type</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                <VisitOption value="in_person" label="In person" hint="At the hospital" register={form.register('visitType')} />
                <VisitOption value="video" label="Video call" hint="Join from your account" register={form.register('visitType')} />
              </div>
            </fieldset>
          ) : (
            <p className="text-sm text-muted-foreground">{offersVideo ? 'Video call from your account' : 'In-person visit at the hospital'}</p>
          )}
          <div className="space-y-2">
            <Label htmlFor="reason">Reason for visit</Label>
            <Textarea id="reason" rows={2} {...form.register('reason')} />
          </div>

          <p className="text-xs text-muted-foreground">
            <span className="text-destructive">*</span> Required field
          </p>

          <div className="flex items-center justify-between gap-3 rounded-md bg-muted/50 px-3 py-2 text-sm">
            <span className="text-muted-foreground">
              {draft.localLabel ? `Selected: ${draft.localLabel}` : 'No time selected yet'}
            </span>
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertTitle>We could not book this appointment</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <Button type="submit" className="w-full" disabled={booking.isPending || !draft.startUtc}>
            {booking.isPending ? 'Booking...' : 'Book appointment'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
