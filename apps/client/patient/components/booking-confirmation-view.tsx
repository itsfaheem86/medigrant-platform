'use client';

import { ArrowRight, CalendarCheck, CheckCircle2, MapPin, Stethoscope } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Detail } from '@/components/booking-detail';
import { PaymentStatus, usePaymentStatus } from '@/features/booking/components/payment-status';
import { ReceiptDownload } from '@/features/booking/components/receipt-download';

export type BookingConfirmationData = {
  id: string;
  status: string;
  startUtc: string;
  endUtc: string;
  doctorName: string;
  doctorSlug: string;
  hospitalName: string;
  hospitalAddress: string | null;
  hospitalTimezone: string;
};


// Full-screen confirmation. Times are shown in the viewer's timezone, with the clinic's zone for reference.
// The receipt download is offered when the link carries the receipt token, which a guest gets from the booking.
export function BookingConfirmationView({
  booking,
  receiptToken,
  returnedFromPayment,
  sessionId,
}: {
  booking: BookingConfirmationData;
  receiptToken?: string;
  // '1' when Stripe sent the patient back after paying, '0' when they left the payment page.
  returnedFromPayment?: string;
  // Stripe's checkout session id, added to the return link by Stripe.
  sessionId?: string;
}) {
  const viewerTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const when = new Date(booking.startUtc);
  const dateLine = when.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const timeLine = when.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const backFromStripe = returnedFromPayment === '1';
  const payment = usePaymentStatus(booking.id, receiptToken, backFromStripe, sessionId);
  // A card booking is only confirmed once paid. Until then the page says the time is held.
  const waiting = payment?.status === 'pending' && !backFromStripe;
  const released = booking.status === 'cancelled' && payment?.status === 'expired';

  return (
    <div className="flex min-h-[78vh] items-center justify-center">
      <div className="w-full max-w-2xl overflow-hidden rounded-3xl bg-background shadow-2xl ring-1 ring-border">
        <div className="relative bg-gradient-to-br from-emerald-500 via-teal-500 to-cyan-600 px-8 py-12 text-center text-white">
          <div className="pointer-events-none absolute -left-10 -top-10 size-40 rounded-full bg-white/10" />
          <div className="pointer-events-none absolute -bottom-12 -right-8 size-52 rounded-full bg-white/10" />
          <span className="relative mx-auto flex size-20 items-center justify-center rounded-full bg-white/20 shadow-lg">
            <CheckCircle2 className="size-11" />
          </span>
          <h1 className="relative mt-5 text-3xl font-semibold tracking-tight md:text-4xl">
            {released ? 'This time was released' : waiting ? 'One step left' : 'You are booked in'}
          </h1>
          <p className="relative mt-2 text-white/90">
            {released
              ? 'The payment did not arrive in time.'
              : waiting
                ? 'Your time is held while you pay. We email the confirmation once the payment arrives.'
                : 'Your appointment is confirmed. We sent the details to your email.'}
          </p>
        </div>

        <div className="space-y-6 p-8">
          <div className="grid gap-4 md:grid-cols-2">
            <Detail icon={Stethoscope} label="Doctor" value={booking.doctorName} />
            <Detail icon={MapPin} label="Hospital" value={booking.hospitalName} sub={booking.hospitalAddress} />
            <Detail icon={CalendarCheck} label="Day" value={dateLine} />
            <Detail icon={CalendarCheck} label="Time" value={timeLine} sub={`Your time zone: ${viewerTimezone}. Clinic time zone: ${booking.hospitalTimezone}`} />
          </div>

          <div className="rounded-2xl bg-muted/50 p-5 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">Before you come in</p>
            <p className="mt-1">Arrive a few minutes early and bring any recent test results. If your symptoms are urgent, call
              your local emergency number instead of attending a routine visit.</p>
          </div>

          {payment && receiptToken && (
            <PaymentStatus payment={payment} bookingId={booking.id} token={receiptToken} returnedFromPayment={backFromStripe} />
          )}

          {receiptToken && (
            <div className="space-y-2 rounded-xl border bg-muted/40 p-4">
              <p className="text-sm text-muted-foreground">
                Download your receipt now. Without an account, this page is the only way back to your booking.
              </p>
              <ReceiptDownload bookingId={booking.id} token={receiptToken} />
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row">
            <Button asChild variant="outline" className="flex-1">
              <Link href={`/doctors/${booking.doctorSlug}`}>View doctor profile</Link>
            </Button>
            <Button asChild className="flex-1">
              <Link href="/doctors">
                Book another appointment <ArrowRight />
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

