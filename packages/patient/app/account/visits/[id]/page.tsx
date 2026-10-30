import { VisitView } from '@/features/account/components/visit-view';

// One visit in the signed-in patient's account: the call, and the doctor's note.
export default async function VisitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="px-4 py-10">
      <VisitView bookingId={id} />
    </main>
  );
}
