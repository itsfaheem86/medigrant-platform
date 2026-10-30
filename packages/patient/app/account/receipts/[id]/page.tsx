import { ReceiptView } from '@/features/account/components/receipt-view';

// A booking's receipt, for the signed-in patient. The API only returns the patient's own bookings.
export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="px-4 py-10">
      <ReceiptView bookingId={id} />
    </main>
  );
}
