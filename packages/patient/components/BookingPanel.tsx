'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { API_URL } from '@/lib/api';
import { useBookingDraft } from '@/lib/booking-draft';

type Slot = { startUtc: string; endUtc: string; localStart: string };

const schema = z.object({
  patientName: z.string().trim().min(2, 'Enter your full name').max(120),
  patientEmail: z.string().trim().email('Enter a valid email'),
  patientPhone: z.string().trim().max(30).optional(),
  reason: z.string().trim().max(500).optional(),
});
type FormValues = z.infer<typeof schema>;

function localDateString(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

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
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [result, setResult] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  // Bumped after a booking attempt to reload the day's slots.
  const [reloadKey, setReloadKey] = useState(0);
  const draft = useBookingDraft();

  const form = useForm<FormValues>({ resolver: zodResolver(schema) });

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
      setReloadKey((k) => k + 1); // the booked time drops off the list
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
    <section className="space-y-5 rounded-xl bg-white p-5 ring-1 ring-slate-200">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-medium">Choose a time</h2>
        <input
          type="date"
          value={date}
          min={localDateString(new Date())}
          onChange={(e) => {
            draft.clear();
            setDate(e.target.value);
          }}
          className="rounded-lg border border-slate-300 px-2 py-1 text-sm"
        />
      </div>
      <p className="text-xs text-slate-500">
        Times shown in {viewerTimezone}. {durationMinutes} minute appointments. Clinic time zone: {hospitalTimezone}.
      </p>

      {loadError && <p className="text-sm text-rose-700">{loadError}</p>}
      {!slots && !loadError && <p className="text-sm text-slate-500">Loading times...</p>}
      {slots && slots.length === 0 && <p className="text-sm text-slate-600">No times left on this day. Try another date.</p>}

      {slots && slots.length > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {slots.map((s) => {
            const label = new Date(s.startUtc).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const selected = draft.startUtc === s.startUtc;
            return (
              <li key={s.startUtc}>
                <button
                  type="button"
                  onClick={() => draft.select(s.startUtc, `${date} ${label}`)}
                  className={`w-full rounded-lg px-2 py-2 text-sm ring-1 ${
                    selected
                      ? 'bg-[var(--chat-brand)] text-[var(--chat-brand-ink)] ring-[var(--chat-brand)]'
                      : 'bg-white ring-slate-300 hover:ring-[var(--chat-brand)]'
                  }`}
                >
                  {label}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3">
        <input
          placeholder="Full name"
          {...form.register('patientName')}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        {form.formState.errors.patientName && (
          <p className="text-xs text-rose-700">{form.formState.errors.patientName.message}</p>
        )}
        <input
          placeholder="Email"
          type="email"
          {...form.register('patientEmail')}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        {form.formState.errors.patientEmail && (
          <p className="text-xs text-rose-700">{form.formState.errors.patientEmail.message}</p>
        )}
        <input
          placeholder="Phone (optional)"
          {...form.register('patientPhone')}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <textarea
          placeholder="Reason for visit (optional)"
          rows={2}
          {...form.register('reason')}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />

        <p className="text-sm text-slate-600">
          {draft.localLabel ? `Selected: ${draft.localLabel}` : 'No time selected yet.'}
        </p>

        <button
          type="submit"
          disabled={form.formState.isSubmitting || !draft.startUtc}
          className="w-full rounded-lg bg-[var(--chat-brand)] px-4 py-2 font-medium text-[var(--chat-brand-ink)] disabled:opacity-50"
        >
          {form.formState.isSubmitting ? 'Booking...' : 'Book appointment'}
        </button>
      </form>

      {result && (
        <p className={result.kind === 'ok' ? 'text-sm text-emerald-800' : 'text-sm text-rose-700'} role="status">
          {result.text}
        </p>
      )}
    </section>
  );
}
