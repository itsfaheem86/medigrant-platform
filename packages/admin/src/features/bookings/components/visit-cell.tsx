import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { getErrorMessage } from '@/lib/errors';
import { BookingRow, Role, useAcceptVideoMutation } from '@/services/api';
import { toast } from 'sonner';

const VIDEO_BASE = import.meta.env.VITE_VIDEO_BASE_URL ?? 'https://meet.jit.si';

// Visit type for one booking. Only the doctor can accept a video request and join the call. Everyone else sees
// the status.
export function VisitCell({ booking, role }: { booking: BookingRow; role: Role }) {
  const [acceptVideo, { isLoading }] = useAcceptVideoMutation();

  if (booking.visitType !== 'video') return <Badge variant="outline">In person</Badge>;

  const isDoctor = role === 'doctor';

  async function onAccept() {
    try {
      await acceptVideo(booking.id).unwrap();
      toast.success('Patient can join the call now');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  if (booking.videoAcceptedAt && booking.videoRoom) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">Video</Badge>
        {isDoctor ? (
          <a className="text-sm font-medium underline-offset-4 hover:underline" href={`${VIDEO_BASE}/${booking.videoRoom}`} target="_blank" rel="noreferrer">
            Join call
          </a>
        ) : (
          <span className="text-xs text-muted-foreground">Accepted by the doctor</span>
        )}
      </div>
    );
  }

  if (booking.videoRequestedAt) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">Video</Badge>
        {isDoctor ? (
          <Button size="sm" onClick={onAccept} disabled={isLoading}>
            {isLoading ? 'Accepting...' : 'Accept request'}
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">Patient asked to join</span>
        )}
      </div>
    );
  }

  return <Badge variant="outline">Video</Badge>;
}
