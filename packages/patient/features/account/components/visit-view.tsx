'use client';

import { ArrowLeft, Building2, CalendarClock, Clock, Hourglass, Receipt, Video } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { AccountBooking, AccountError, accountApi } from '@/features/account/api';
import { useAccountBookings, useRequestVideo } from '@/features/account/hooks/use-account-bookings';
import { VideoCall } from '@/features/account/components/video-call';
import { VisitNoteCard } from '@/features/account/components/visit-note-card';

// One visit of the patient. The header says who, where and when. For a video visit, the call panel shows the next
// step: ask to join, wait for the doctor, or join. The doctor's note and files sit beside it.
export function VisitView({ bookingId }: { bookingId: string }) {
  const { data: bookings, isLoading } = useAccountBookings(true);
  const booking = bookings?.find((b) => b.id === bookingId);

  if (isLoading) return <p className="py-24 text-center text-sm text-muted-foreground">Loading your visit...</p>;
  if (!booking) {
    return (
      <div className="mx-auto max-w-md space-y-4 py-24 text-center">
        <p className="text-lg font-semibold">This visit is not in your account</p>
        <p className="text-sm text-muted-foreground">It may have been booked without signing in.</p>
        <Link href="/account" className="inline-block text-sm font-medium text-teal-700 hover:underline">
          Back to my bookings
        </Link>
      </div>
    );
  }

  const isVideo = booking.visitType === 'video';
  const isLive = isVideo && booking.status === 'confirmed';
  const when = new Date(booking.startUtc);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Link href="/account" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition hover:text-foreground">
        <ArrowLeft className="size-4" />
        My bookings
      </Link>

      <section className="flex flex-col gap-6 overflow-hidden rounded-3xl bg-gradient-to-br from-teal-600 via-teal-600 to-cyan-700 p-6 text-white shadow-lg sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div className="flex items-center gap-5">
          <div className="flex w-20 shrink-0 flex-col items-center rounded-2xl bg-white/15 py-3 backdrop-blur">
            <span className="text-xs font-semibold uppercase tracking-wider">
              {when.toLocaleDateString(undefined, { month: 'short' })}
            </span>
            <span className="text-3xl font-bold leading-none">{when.getDate()}</span>
            <span className="mt-1 text-xs text-teal-50">{when.toLocaleDateString(undefined, { weekday: 'short' })}</span>
          </div>
          <div className="min-w-0">
            <p className="text-2xl font-semibold tracking-tight">{booking.doctor.displayName}</p>
            <p className="text-teal-50/90">{booking.hospital.name}</p>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-teal-50">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="size-4" />
                {when.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
              </span>
              <span className="inline-flex items-center gap-1.5">
                {isVideo ? <Video className="size-4" /> : <Building2 className="size-4" />}
                {isVideo ? 'Video call' : 'In-person visit'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CalendarClock className="size-4" />
                {when.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-medium capitalize">{booking.status}</span>
          <Link
            href={`/account/receipts/${booking.id}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-medium text-teal-800 transition hover:bg-teal-50"
          >
            <Receipt className="size-4" />
            Receipt
          </Link>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-5">
        {isLive && (
          <section className="rounded-3xl border bg-white p-6 shadow-sm lg:col-span-3">
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold">Video call</h2>
                <p className="text-sm text-muted-foreground">
                  {booking.videoStatus === 'accepted'
                    ? 'Join when you are ready. Your doctor will see you once you join.'
                    : 'Ask to join, and the call opens here once your doctor accepts.'}
                </p>
              </div>
              {booking.videoStatus === 'accepted' && (
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">Ready</span>
              )}
            </div>

            {booking.videoStatus === 'accepted' && <VideoCall getSession={() => accountApi.videoSession(booking.id)} />}
            {booking.videoStatus === 'requested' && <WaitingForDoctor />}
            {booking.videoStatus === 'none' && <RequestJoin bookingId={booking.id} />}
          </section>
        )}

        <VisitNoteCard
          bookingId={booking.id}
          showEmpty
          className={isLive ? 'lg:col-span-2' : 'lg:col-span-5'}
        />
      </div>
    </div>
  );
}

// Shown after the patient asks. The doctor accepts from their side.
function WaitingForDoctor() {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl bg-slate-50 py-12 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-amber-50 text-amber-600">
        <Hourglass className="size-7 animate-pulse" />
      </span>
      <p className="font-medium">Waiting for your doctor</p>
      <p className="max-w-xs text-sm text-muted-foreground">Your request has been sent. The call opens here as soon as the doctor accepts.</p>
    </div>
  );
}

// The patient asks to join. The doctor then accepts.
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
    <div className="flex flex-col items-center gap-4 rounded-2xl bg-slate-50 py-12 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-teal-50 text-teal-700">
        <Video className="size-7" />
      </span>
      <div className="space-y-1">
        <p className="font-medium">Ready when your doctor is</p>
        <p className="max-w-xs text-sm text-muted-foreground">Send a request to join. Your doctor will let you in.</p>
      </div>
      <Button onClick={onRequest} disabled={requestVideo.isPending} className="rounded-full bg-teal-600 px-6 hover:bg-teal-700">
        {requestVideo.isPending ? 'Sending...' : 'Request to join'}
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
