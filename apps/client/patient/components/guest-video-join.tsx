'use client';

import { AccountError, CallSession } from '@/features/account/api';
import { VideoCall } from '@/features/account/components/video-call';
import { API_URL } from '@/lib/api';

// Joins an online visit from the booking email. The API checks the token and the join window before it issues a call.
export function GuestVideoJoin({ bookingId, token }: { bookingId: string; token: string }) {
  async function getSession(): Promise<CallSession> {
    const res = await fetch(
      `${API_URL}/patient/bookings/${encodeURIComponent(bookingId)}/video/session?token=${encodeURIComponent(token)}`,
      { cache: 'no-store' },
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new AccountError(data.message || 'The call could not start. Please try again.', res.status);
    return data as CallSession;
  }

  return <VideoCall getSession={getSession} />;
}
