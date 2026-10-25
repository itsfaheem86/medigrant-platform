'use client';

import { ArrowRight, CalendarCheck, CheckCircle2, MapPin, Stethoscope } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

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
export function BookingConfirmationView({ booking }: { booking: BookingConfirmationData }) {
  const viewerTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const when = new Date(booking.startUtc);
  const dateLine = when.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const timeLine = when.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="flex min-h-[78vh] items-center justify-center">
      <div className="w-full max-w-2xl overflow-hidden rounded-3xl bg-background shadow-2xl ring-1 ring-border">
        <div className="relative bg-gradient-to-br from-emerald-500 via-teal-500 to-cyan-600 px-8 py-12 text-center text-white">
          <div className="pointer-events-none absolute -left-10 -top-10 size-40 rounded-full bg-white/10" />
          <div className="pointer-events-none absolute -bottom-12 -right-8 size-52 rounded-full bg-white/10" />
          <span className="relative mx-auto flex size-20 items-center justify-center rounded-full bg-white/20 shadow-lg">
            <CheckCircle2 className="size-11" />
          </span>
          <h1 className="relative mt-5 text-3xl font-semibold tracking-tight md:text-4xl">You are booked in</h1>
          <p className="relative mt-2 text-white/90">Your appointment is confirmed. We sent the details to your email.</p>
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

function Detail({
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  sub?: string | null;
}) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border p-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <Icon className="size-5" />
      </span>
      <div className="min-w-0">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="font-semibold">{value}</p>
        {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
      </div>
    </div>
  );
}
