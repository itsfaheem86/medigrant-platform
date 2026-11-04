import { API_URL, PAYMENTS_URL } from '@/lib/api';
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
  // For a doctor with a fee: pay now by card, or at the hospital.
  paymentMethod?: 'card' | 'cash';
};

export type CreatedBooking = {
  id: string;
  status: string;
  receiptToken: string;
  priceCents: number;
  currency: string;
  paymentStatus: string;
  // Set for a card booking: the payments service opens the checkout with it.
  paymentToken: string | null;
};

// Opens Stripe's checkout for a card booking. The token from the booking fixes the amount and the hospital.
export async function startCardCheckout(paymentToken: string): Promise<string> {
  const res = await fetch(`${PAYMENTS_URL}/bookings/checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paymentToken }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new BookingError(body.message ?? 'Could not open the card payment.', res.status);
  return body.url as string;
}

// Back from Stripe: the payments service asks Stripe about this session and records the payment if it is done, so the
// booking is confirmed without waiting for Stripe's webhook. Best effort: the page checks the receipt either way.
export async function confirmCardReturn(sessionId: string): Promise<void> {
  await fetch(`${PAYMENTS_URL}/bookings/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId }),
  }).catch(() => undefined);
}

// A new payment token for a card booking whose payment was not finished, for the "Pay now" button.
export async function fetchGuestPaymentToken(bookingId: string, token: string): Promise<string> {
  const res = await fetch(
    `${API_URL}/patient/bookings/${encodeURIComponent(bookingId)}/payment-token?token=${encodeURIComponent(token)}`,
    { cache: 'no-store' },
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new BookingError(body.message ?? 'This booking can no longer be paid.', res.status);
  return body.paymentToken as string;
}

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

// One key per booking form. The server answers a repeat with the same key with the booking the first request made,
// so a double tap or a retry after a dropped connection cannot book twice.
export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

export async function postBooking(payload: BookingPayload, idempotencyKey: string): Promise<CreatedBooking> {
  const res = await fetch(`${API_URL}/patient/bookings`, {
    method: 'POST',
    // Sends the patient's session cookie, so a signed-in patient's booking is saved to their account.
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new BookingError(body.message ?? 'Booking failed. Please try again.', res.status);
  return body;
}
