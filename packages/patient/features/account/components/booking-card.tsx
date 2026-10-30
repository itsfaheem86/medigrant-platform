'use client';

import { Building2, CalendarClock, FileText, MapPin, Receipt, Video, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { AccountBooking, AccountError } from '@/features/account/api';
import { useCancelBooking } from '@/features/account/hooks/use-account-bookings';
import { StatusPill } from '@/features/account/components/status-pill';

export function BookingCard({ booking, cancellable = false }: { booking: AccountBooking; cancellable?: boolean }) {
  const cancel = useCancelBooking();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = new Date(booking.startUtc);
  const isVideo = booking.visitType === 'video';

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
    <Card className="overflow-hidden">
      <CardContent className="p-0">
        <div className="flex gap-4 p-5">
          {/* The date, on the left, so the day is the first thing seen. */}
          <div className="flex w-16 shrink-0 flex-col items-center justify-center rounded-xl bg-teal-50 py-3 text-teal-800">
            <span className="text-[11px] font-semibold uppercase tracking-wider">
              {start.toLocaleDateString(undefined, { month: 'short' })}
            </span>
            <span className="text-2xl font-bold leading-none">{start.getDate()}</span>
            <span className="mt-1 text-[11px]">{start.toLocaleDateString(undefined, { weekday: 'short' })}</span>
          </div>

          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold">{booking.doctor.displayName}</p>
                <p className="truncate text-sm text-muted-foreground">{booking.hospital.name}</p>
              </div>
              <StatusPill status={booking.status} />
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <CalendarClock className="size-4" />
                {start.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
              </span>
              <span className="inline-flex items-center gap-1.5">
                {isVideo ? <Video className="size-4" /> : <Building2 className="size-4" />}
                {isVideo ? 'Video call' : 'In-person visit'}
              </span>
              {!isVideo && booking.hospital.address && (
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <MapPin className="size-4 shrink-0" />
                  <span className="truncate">{booking.hospital.address}</span>
                </span>
              )}
            </div>

          </div>
        </div>

        {(booking.status !== 'cancelled' || (cancellable && confirming)) && (
          <div className="flex flex-wrap items-center gap-2 border-t bg-muted/40 px-5 py-3">
            {booking.status === 'confirmed' && isVideo && (
              <Link
                href={`/account/visits/${booking.id}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border bg-white px-3 text-sm font-medium hover:bg-accent"
              >
                <Video className="size-4" />
                Video visit
              </Link>
            )}
            {booking.status === 'completed' && (
              <Link
                href={`/account/visits/${booking.id}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border bg-white px-3 text-sm font-medium hover:bg-accent"
              >
                <FileText className="size-4" />
                Visit notes
              </Link>
            )}
            {booking.status !== 'cancelled' && (
              <Link
                href={`/account/receipts/${booking.id}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border bg-white px-3 text-sm font-medium hover:bg-accent"
              >
                <Receipt className="size-4" />
                Receipt
              </Link>
            )}

            {cancellable &&
              (confirming ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm">Cancel this appointment?</span>
                  <Button size="sm" variant="destructive" onClick={onCancel} disabled={cancel.isPending}>
                    <XCircle className="size-4" />
                    {cancel.isPending ? 'Cancelling...' : 'Yes, cancel'}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                    Keep it
                  </Button>
                </div>
              ) : (
                <Button size="sm" variant="outline" className="bg-white text-rose-700 hover:bg-rose-50 hover:text-rose-800" onClick={() => setConfirming(true)}>
                  <XCircle className="size-4" />
                  Cancel appointment
                </Button>
              ))}
          </div>
        )}

        {error && <p className="px-5 pb-4 text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}
