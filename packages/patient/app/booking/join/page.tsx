import { notFound } from 'next/navigation';
import { GuestVideoJoin } from '@/components/guest-video-join';

// The join link from the booking email. The receipt token in the link proves it belongs to this booking.
export default async function BookingJoinPage({ searchParams }: { searchParams: Promise<{ ref?: string; t?: string }> }) {
  const { ref, t } = await searchParams;
  if (!ref || !t) notFound();

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">Your online visit</h1>
        <p className="text-sm text-muted-foreground">
          The call opens 15 minutes before your appointment. Allow camera and microphone when your browser asks.
        </p>
      </div>
      <GuestVideoJoin bookingId={ref} token={t} />
    </main>
  );
}
