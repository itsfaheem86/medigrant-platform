'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { AccountSettings } from '@/features/account/components/account-settings';
import { AccountBooking, AccountError } from '@/features/account/api';
import { useAccountBookings, useCancelBooking } from '@/features/account/hooks/use-account-bookings';
import { usePatientMe } from '@/features/account/hooks/use-patient';

export default function AccountPage() {
  const me = usePatientMe();
  const bookings = useAccountBookings(Boolean(me.data));

  if (me.isLoading) return <p className="py-16 text-center text-sm text-muted-foreground">Loading your account...</p>;

  if (!me.data) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <h1 className="text-2xl font-semibold">Sign in to see your appointments</h1>
        <p className="mt-2 text-sm text-muted-foreground">Bookings made while signed in are saved here.</p>
        <div className="mt-6 flex justify-center gap-3">
          <Button asChild>
            <Link href="/login">Sign in</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/register">Create account</Link>
          </Button>
        </div>
      </div>
    );
  }

  const now = Date.now();
  const all = bookings.data ?? [];
  const upcoming = all.filter((b) => b.status === 'confirmed' && new Date(b.endUtc).getTime() > now).sort(byStart);
  const past = all.filter((b) => !upcoming.includes(b)).sort(byStart).reverse();

  return (
    <div className="space-y-10 py-10">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Hello, {me.data.name.split(' ')[0]}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{me.data.email}</p>
      </div>

      <AccountSettings me={me.data} />

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Upcoming appointments</h2>
        {bookings.isLoading && <p className="text-sm text-muted-foreground">Loading...</p>}
        {!bookings.isLoading && upcoming.length === 0 && (
          <EmptyState text="No upcoming appointments." actionHref="/doctors" actionLabel="Find a doctor" />
        )}
        <div className="grid gap-4 md:grid-cols-2">
          {upcoming.map((b) => (
            <BookingCard key={b.id} booking={b} cancellable />
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Past and cancelled</h2>
        {!bookings.isLoading && past.length === 0 && <EmptyState text="Nothing here yet." />}
        <div className="grid gap-4 md:grid-cols-2">
          {past.map((b) => (
            <BookingCard key={b.id} booking={b} />
          ))}
        </div>
      </section>
    </div>
  );
}

function byStart(a: AccountBooking, b: AccountBooking) {
  return new Date(a.startUtc).getTime() - new Date(b.startUtc).getTime();
}

function EmptyState({ text, actionHref, actionLabel }: { text: string; actionHref?: string; actionLabel?: string }) {
  return (
    <div className="rounded-xl border border-dashed py-8 text-center text-sm text-muted-foreground">
      <p>{text}</p>
      {actionHref && (
        <Link href={actionHref} className="mt-2 inline-block font-medium text-foreground underline-offset-4 hover:underline">
          {actionLabel}
        </Link>
      )}
    </div>
  );
}

function BookingCard({ booking, cancellable = false }: { booking: AccountBooking; cancellable?: boolean }) {
  const cancel = useCancelBooking();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = new Date(booking.startUtc);

  async function onCancel() {
    setError(null);
    try {
      await cancel.mutateAsync(booking.id);
      setConfirming(false);
    } catch (err) {
      setError(err instanceof AccountError ? err.message : 'Could not cancel. Please try again.');
    }
  }

  return (
    <Card>
      <CardContent className="space-y-3 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-semibold">{booking.doctor.displayName}</p>
            <p className="text-sm text-muted-foreground">{booking.hospital.name}</p>
          </div>
          <StatusPill status={booking.status} />
        </div>
        <p className="text-sm">
          {start.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
          {' · '}
          {start.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
        </p>
        {booking.hospital.address && <p className="text-xs text-muted-foreground">{booking.hospital.address}</p>}

        {cancellable &&
          (confirming ? (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-sm">Cancel this appointment?</span>
              <Button size="sm" variant="destructive" onClick={onCancel} disabled={cancel.isPending}>
                {cancel.isPending ? 'Cancelling...' : 'Yes, cancel'}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                Keep it
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="outline" onClick={() => setConfirming(true)}>
              Cancel appointment
            </Button>
          ))}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}

function StatusPill({ status }: { status: AccountBooking['status'] }) {
  const label = status === 'confirmed' ? 'Confirmed' : status === 'cancelled' ? 'Cancelled' : 'Completed';
  const tone = status === 'confirmed' ? 'bg-emerald-100 text-emerald-800' : 'bg-muted text-muted-foreground';
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${tone}`}>{label}</span>;
}
