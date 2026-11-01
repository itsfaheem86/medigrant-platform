'use client';

import { AccountBooking } from '@/features/account/api';
import { useAccountBookings } from '@/features/account/hooks/use-account-bookings';
import { usePatientMe } from '@/features/account/hooks/use-patient';
import { BookingCard } from '@/features/account/components/booking-card';
import { EmptyState } from '@/features/account/components/empty-state';

// Appointments screen: upcoming and past bookings. Details and password are on their own screens.
export default function AccountAppointmentsPage() {
  const me = usePatientMe();
  const bookings = useAccountBookings(Boolean(me.data));

  if (!me.data) return null;

  const now = Date.now();
  const all = bookings.data ?? [];
  const upcoming = all.filter((b) => b.status === 'confirmed' && new Date(b.endUtc).getTime() > now).sort(byStart);
  const past = all.filter((b) => !upcoming.includes(b)).sort(byStart).reverse();

  return (
    <div className="space-y-10">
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

