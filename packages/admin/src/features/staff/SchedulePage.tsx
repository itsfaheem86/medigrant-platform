import { PageHeader } from '@/components/page-header';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { DoctorEditor } from './DoctorEditor';

// A doctor edits only their own schedule. The API enforces this too.
export function SchedulePage({ doctorId }: { doctorId: string | null }) {
  return (
    <div className="space-y-6">
      <PageHeader title="My schedule" description="Set your appointment length and the hours you are available." />
      {doctorId ? (
        <div className="max-w-3xl">
          <DoctorEditor doctorId={doctorId} />
        </div>
      ) : (
        <Alert>
          <AlertDescription>Your doctor profile is not set up yet. Ask your hospital admin.</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
