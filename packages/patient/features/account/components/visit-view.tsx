'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { AccountError } from '@/features/account/api';
import { useRequestVideo } from '@/features/account/hooks/use-account-bookings';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { accountApi } from '@/features/account/api';
import { useAccountBookings } from '@/features/account/hooks/use-account-bookings';
import { VideoCall } from '@/features/account/components/video-call';
import { VisitNoteCard } from '@/features/account/components/visit-note-card';

// The button that asks the doctor to let the patient into the call. The doctor's acceptance then opens the call here.
function RequestJoin({ bookingId }: { bookingId: string }) {
  const requestVideo = useRequestVideo();
  const [error, setError] = useState<string | null>(null);

  async function onRequest() {
    setError(null);
    try {
      await requestVideo.mutateAsync(bookingId);
    } catch (err) {
      setError(err instanceof AccountError ? err.message : 'Could not send the request. Please try again.');
    }
  }

  return (
    <div className="flex flex-col items-center gap-3 py-8">
      <Button onClick={onRequest} disabled={requestVideo.isPending}>
        {requestVideo.isPending ? 'Sending...' : 'Request to join'}
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

// One visit of the patient: the call for a video visit, and the doctor's note with its files.
export function VisitView({ bookingId }: { bookingId: string }) {
  const { data: bookings, isLoading } = useAccountBookings(true);
  const booking = bookings?.find((b) => b.id === bookingId);

  if (isLoading) return <p className="py-16 text-center text-sm text-muted-foreground">Loading your visit...</p>;
  if (!booking) {
    return (
      <div className="space-y-4 py-16 text-center">
        <p className="text-sm text-muted-foreground">This visit was not found in your account.</p>
        <Link href="/account" className="text-sm underline underline-offset-4">
          Back to my bookings
        </Link>
      </div>
    );
  }

  const canCall = booking.visitType === 'video' && booking.status === 'confirmed' && booking.videoStatus === 'accepted';
  const canRequest = booking.visitType === 'video' && booking.status === 'confirmed' && booking.videoStatus === 'none';

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link href="/account" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          Back to my bookings
        </Link>
        <Link href={`/account/receipts/${booking.id}`} className="text-sm font-medium underline-offset-4 hover:underline">
          Receipt
        </Link>
      </div>

      <div>
        <p className="text-lg font-semibold">{booking.doctor.displayName}</p>
        <p className="text-sm text-muted-foreground">{booking.hospital.name}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
      {booking.visitType === 'video' && booking.status === 'confirmed' && (
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Video call</CardTitle>
            <CardDescription>
              {canCall
                ? 'Join when you are ready. Your doctor will see you once you join.'
                : 'Ask to join, and the call opens here once the doctor accepts.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {canCall && <VideoCall getSession={() => accountApi.videoSession(booking.id)} />}
            {canRequest && <RequestJoin bookingId={booking.id} />}
            {booking.videoStatus === 'requested' && (
              <p className="py-8 text-center text-sm text-muted-foreground">Waiting for the doctor to accept your request.</p>
            )}
            {booking.status !== 'confirmed' && (
              <p className="py-8 text-center text-sm text-muted-foreground">This visit is no longer active.</p>
            )}
          </CardContent>
        </Card>
      )}

      <VisitNoteCard
        bookingId={booking.id}
        className={booking.visitType === 'video' && booking.status === 'confirmed' ? 'lg:col-span-2' : 'lg:col-span-5'}
      />
      </div>
    </div>
  );
}
