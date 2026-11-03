import { API_URL } from '@/lib/api';

export type PatientMe = { id: string; name: string; email: string; phone: string | null };

export type AccountBooking = {
  id: string;
  startUtc: string;
  endUtc: string;
  // The timezone the booking was made in. Shown next to the time, so the patient sees the clinic's own clock.
  timezone: string;
  status: 'confirmed' | 'completed' | 'cancelled';
  visitType: 'in_person' | 'video';
  videoStatus: 'none' | 'requested' | 'accepted' | null;
  doctor: { displayName: string; slug: string };
  hospital: { name: string; address: string | null };
};

// The receipt for one of the patient's own bookings. Shows what is needed to verify the appointment.
export type AccountReceipt = {
  receiptNumber: string;
  // Set for a guest's online visit: where to join the call.
  joinUrl?: string;
  issuedAt: string;
  hospital: { name: string; address: string | null };
  booking: {
    startUtc: string;
    endUtc: string;
    timezone: string;
    status: 'confirmed' | 'completed' | 'cancelled';
    visitType: 'in_person' | 'video';
    patientName: string;
    patientEmail: string | null;
    patientPhone: string | null;
    reason: string | null;
    doctorName: string;
  };
  // null for a free booking.
  payment?: {
    amountCents: number;
    currency: string;
    method: 'none' | 'card' | 'cash';
    status: 'not_required' | 'pending' | 'paid' | 'due' | 'expired' | 'refund_due' | 'refunded';
    paidAt: string | null;
    holdExpiresAt?: string | null;
    summary: string;
  } | null;
};

// A doctor's note after a visit, and its files. url is null until the file storage is configured.
export type VisitNote = {
  text: string;
  attachments: { id: string; filename: string; contentType: string; url: string | null }[];
};

// What the browser needs to join the call. The token is short-lived and only for this visit.
export type CallSession = { appId: string; channel: string; uid: number; token: string };

export class AccountError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

// Session is an httpOnly cookie set by the API, so every request sends credentials.
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    cache: 'no-store',
    credentials: 'include',
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = Array.isArray(body.message) ? body.message.join(', ') : (body.message ?? 'Something went wrong');
    throw new AccountError(message, res.status);
  }
  return body as T;
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });

export const accountApi = {
  me: () => request<PatientMe>('/patient/auth/me'),
  login: (input: { email: string; password: string }) => post<PatientMe>('/patient/auth/login', input),
  register: (input: { name: string; email: string; password: string; phone?: string }) =>
    post<PatientMe>('/patient/auth/register', input),
  logout: () => post<{ ok: boolean }>('/patient/auth/logout'),
  updateMe: (input: { name?: string; phone?: string }) =>
    request<PatientMe>('/patient/auth/me', { method: 'PATCH', body: JSON.stringify(input) }),
  // Ends the other sessions. This browser stays signed in.
  changePassword: (input: { currentPassword: string; newPassword: string }) =>
    post<{ ok: boolean }>('/patient/account/password', input),
  forgotPassword: (email: string) => post<{ ok: boolean }>('/patient/auth/forgot', { email }),
  resetPassword: (token: string, password: string) => post<{ ok: boolean }>('/patient/auth/reset', { token, password }),
  bookings: () => request<AccountBooking[]>('/patient/account/bookings'),
  receipt: (id: string) => request<AccountReceipt>(`/patient/account/bookings/${id}/receipt`),
  visitNote: (id: string) => request<VisitNote>(`/patient/account/bookings/${id}/note`),
  videoSession: (id: string) => post<CallSession>(`/patient/account/bookings/${id}/video/session`),
  requestVideo: (id: string) => post<{ videoStatus: string }>(`/patient/account/bookings/${id}/video/request`),
  cancelBooking: (id: string) => post<{ id: string; status: string }>(`/patient/account/bookings/${id}/cancel`),
};
