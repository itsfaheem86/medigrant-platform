import { JoinCallButton } from '@/components/join-call-button';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { getErrorMessage } from '@/lib/errors';
import { BookingRow, Role, useAcceptVideoMutation } from '@/services/api';
import { toast } from 'sonner';

// Visit type for one booking. The doctor can open the call on any confirmed video visit, and accepts a patient's
// request to join. Everyone else sees the status.
export function VisitCell({ booking, role }: { booking: BookingRow; role: Role }) {
  const [acceptVideo, { isLoading }] = useAcceptVideoMutation();

  if (booking.visitType !== 'video') return <Badge variant="outline">In person</Badge>;

  const isDoctor = role === 'doctor';
  const canOpen = isDoctor && booking.status === 'confirmed' && !!booking.videoRoom;
  const needsAccept = !!booking.videoRequestedAt && !booking.videoAcceptedAt;

  async function onAccept() {
    try {
      await acceptVideo(booking.id).unwrap();
      toast.success('Patient can join the call now');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant="outline">Video</Badge>
      {canOpen && <JoinCallButton href={`/visits/${booking.id}`} />}
      {isDoctor && needsAccept && (
        <Button size="sm" onClick={onAccept} disabled={isLoading}>
          {isLoading ? 'Accepting...' : 'Accept request'}
        </Button>
      )}
      {!isDoctor && booking.videoAcceptedAt && <span className="text-xs text-muted-foreground">Accepted by the doctor</span>}
      {!isDoctor && !booking.videoAcceptedAt && booking.videoRequestedAt && (
        <span className="text-xs text-muted-foreground">Patient asked to join</span>
      )}
    </div>
  );
}
