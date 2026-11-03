import { notFound } from 'next/navigation';
import { BookingConfirmationData, BookingConfirmationView } from '@/components/booking-confirmation-view';
import { API_URL } from '@/lib/api';

// Reads the confirmation by booking id. The API returns only time, doctor and hospital, never patient details.
export default async function BookingConfirmedPage({ searchParams }: { searchParams: Promise<{ ref?: string; t?: string; paid?: string; session_id?: string }> }) {
  const { ref, t, paid, session_id } = await searchParams;
  if (!ref) notFound();

  const res = await fetch(`${API_URL}/patient/bookings/${encodeURIComponent(ref)}/confirmation`, { cache: 'no-store' });
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`Could not load your booking (${res.status})`);
  const booking = (await res.json()) as BookingConfirmationData;

  return <BookingConfirmationView booking={booking} receiptToken={t} returnedFromPayment={paid} sessionId={session_id} />;
}
