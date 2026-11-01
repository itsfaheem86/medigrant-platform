import { API_URL } from '@/lib/api';
import type { AccountReceipt } from '@/features/account/api';

export type Slot = { startUtc: string; endUtc: string; localStart: string };

export class BookingError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export type BookingPayload = {
  doctorId: string;
  startUtc: string;
  patientName: string;
  patientEmail: string;
  patientPhone?: string;
  reason?: string;
  visitType?: 'in_person' | 'video';
  timezone?: string;
};

// Slot list for one clinic day. Public routes use the doctor's slug. Errors carry the API message so the UI can show it.
export async function fetchDaySlots(doctorSlug: string, day: string, timezone: string): Promise<Slot[]> {
  const res = await fetch(
    `${API_URL}/patient/doctors/${encodeURIComponent(doctorSlug)}/slots?from=${day}&to=${day}&timezone=${encodeURIComponent(timezone)}`,
    { cache: 'no-store' },
  );
  const body = await res.json();
  if (!res.ok) throw new Error(body.message ?? 'Could not load times');
  return body.slots as Slot[];
}

// The receipt of a guest booking. The token is the one the booking response gave, so only the person who booked
// can fetch it.
export async function fetchGuestReceipt(bookingId: string, token: string): Promise<AccountReceipt> {
  const res = await fetch(
    `${API_URL}/patient/bookings/${encodeURIComponent(bookingId)}/receipt?token=${encodeURIComponent(token)}`,
    { cache: 'no-store' },
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new BookingError(body.message ?? 'Could not load the receipt.', res.status);
  return body as AccountReceipt;
}

export async function postBooking(payload: BookingPayload) {
  const res = await fetch(`${API_URL}/patient/bookings`, {
    method: 'POST',
    // Sends the patient's session cookie, so a signed-in patient's booking is saved to their account.
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new BookingError(body.message ?? 'Booking failed. Please try again.', res.status);
  return body;
}
