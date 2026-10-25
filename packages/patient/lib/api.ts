// Shared by server and client components. Set NEXT_PUBLIC_API_URL per environment.
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api';

export type Specialty = { id: string; name: string; slug: string };

export type DoctorCard = {
  id: string;
  displayName: string;
  durationMinutes: number;
  hospital: { name: string; slug: string; address: string | null };
  specialties: { specialty: { name: string; slug: string } }[];
};

export type DoctorProfile = DoctorCard & {
  slotIntervalMinutes: number;
  hospital: DoctorCard['hospital'] & { timezone: string };
};

export type Hospital = { id: string; name: string; slug: string; address: string | null; timezone: string };

export async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Request to ${path} failed with ${res.status}`);
  return (await res.json()) as T;
}
