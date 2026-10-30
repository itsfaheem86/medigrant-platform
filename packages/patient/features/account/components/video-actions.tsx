'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { AccountBooking, AccountError } from '@/features/account/api';
import { useJoinVideo, useRequestVideo } from '@/features/account/hooks/use-account-bookings';

// Video visit controls. The patient asks to join, waits for the doctor to accept, then joins. After acceptance the
// join button stays, so a dropped connection can be rejoined straight away.
export function VideoActions({ booking }: { booking: AccountBooking }) {
  const requestVideo = useRequestVideo();
  const joinVideo = useJoinVideo();
  const [error, setError] = useState<string | null>(null);

  async function onRequest() {
    setError(null);
    try {
      await requestVideo.mutateAsync(booking.id);
    } catch (err) {
      setError(err instanceof AccountError ? err.message : 'Could not send the request. Please try again.');
    }
  }

  async function onJoin() {
    setError(null);
    // Opened before the request, so the browser treats the click as user action and does not block the call window.
    const callWindow = window.open('', '_blank');
    try {
      const { joinUrl } = await joinVideo.mutateAsync(booking.id);
      if (callWindow) callWindow.location.href = joinUrl;
      else window.location.href = joinUrl;
    } catch (err) {
      callWindow?.close();
      setError(err instanceof AccountError ? err.message : 'Could not open the call. Please try again.');
    }
  }

  if (booking.videoStatus === 'accepted') {
    return (
      <div className="space-y-2">
        <Button size="sm" onClick={onJoin} disabled={joinVideo.isPending}>
          {joinVideo.isPending ? 'Opening...' : 'Join video call'}
        </Button>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    );
  }

  if (booking.videoStatus === 'requested') {
    return <p className="text-sm text-muted-foreground">Waiting for the doctor to accept your request.</p>;
  }

  return (
    <div className="space-y-2">
      <Button size="sm" variant="outline" onClick={onRequest} disabled={requestVideo.isPending}>
        {requestVideo.isPending ? 'Sending...' : 'Request to join'}
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
