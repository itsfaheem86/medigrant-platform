// Shared by server and client components. Set NEXT_PUBLIC_API_URL per environment.
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api';
// The payments service. In production it shares the API's host, under /api/payments. In development it runs on its own
// port, so set NEXT_PUBLIC_PAYMENTS_URL (for example http://localhost:3003/api/payments).
// With no setting and the local API, the local payments service on port 3003 is used.
export const PAYMENTS_URL =
  process.env.NEXT_PUBLIC_PAYMENTS_URL ??
  (API_URL === 'http://localhost:3001/api' ? 'http://localhost:3003/api/payments' : `${API_URL}/payments`);

// An amount in cents, in the given ISO currency, for display.
export function formatMoney(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency.toUpperCase()}`;
  }
}

export type Specialty = { id: string; name: string; slug: string };

export type DoctorCard = {
  id: string;
  slug: string;
  displayName: string;
  photoUrl: string | null;
  durationMinutes: number;
  hospital: { name: string; slug: string; address: string | null };
  specialties: { specialty: { name: string; slug: string } }[];
};

export type DoctorProfile = DoctorCard & {
  slotIntervalMinutes: number;
  offersInPerson: boolean;
  offersVideo: boolean;
  // Consultation fee in cents, in the hospital's currency. Zero is free.
  feeCents: number;
  // cardPaymentsEnabled: the hospital takes cards online. Paying at the hospital is always possible.
  hospital: DoctorCard['hospital'] & { timezone: string; currency: string; cardPaymentsEnabled: boolean };
};

export type Hospital = { id: string; name: string; slug: string; address: string | null; timezone: string };

export type QaEntry = { id: string; question: string; answer: string };

export async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Request to ${path} failed with ${res.status}`);
  return (await res.json()) as T;
}

// Initials for the avatar fallback when a doctor has no photo yet.
export function initialsOf(name: string): string {
  return name
    .replace(/^Dr\.?\s*/i, '')
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}
