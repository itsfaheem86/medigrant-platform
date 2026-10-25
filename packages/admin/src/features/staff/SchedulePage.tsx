import { DoctorEditor } from './DoctorEditor';

// A doctor edits only their own schedule. The API enforces this too.
export function SchedulePage({ doctorId }: { doctorId: string | null }) {
  if (!doctorId) return <p className="text-slate-600">Your doctor profile is not set up yet. Ask your hospital admin.</p>;
  return <DoctorEditor doctorId={doctorId} />;
}
