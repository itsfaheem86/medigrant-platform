'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { AccountBooking, AccountError } from '@/features/account/api';
import { useCancelBooking } from '@/features/account/hooks/use-account-bookings';
import { StatusPill } from '@/features/account/components/status-pill';
import { VideoActions } from '@/features/account/components/video-actions';

export function BookingCard({ booking, cancellable = false }: { booking: AccountBooking; cancellable?: boolean }) {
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
        <p className="text-xs font-medium">{booking.visitType === 'video' ? 'Video call' : 'In-person visit'}</p>
        {booking.visitType !== 'video' && booking.hospital.address && <p className="text-xs text-muted-foreground">{booking.hospital.address}</p>}
        {cancellable && booking.visitType === 'video' && <VideoActions booking={booking} />}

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
