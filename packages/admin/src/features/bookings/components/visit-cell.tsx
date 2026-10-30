import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { getErrorMessage } from '@/lib/errors';
import { BookingRow, useAcceptVideoMutation } from '@/services/api';
import { toast } from 'sonner';

const VIDEO_BASE = import.meta.env.VITE_VIDEO_BASE_URL ?? 'https://meet.jit.si';

// Visit type for one booking. A video visit shows the doctor's accept button once the patient has asked to join,
// and the join link after that.
export function VisitCell({ booking }: { booking: BookingRow }) {
  const [acceptVideo, { isLoading }] = useAcceptVideoMutation();

  if (booking.visitType !== 'video') return <Badge variant="outline">In person</Badge>;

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
        <a className="text-sm font-medium underline-offset-4 hover:underline" href={`${VIDEO_BASE}/${booking.videoRoom}`} target="_blank" rel="noreferrer">
          Join call
        </a>
      </div>
    );
  }

  if (booking.videoRequestedAt) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">Video</Badge>
        <Button size="sm" onClick={onAccept} disabled={isLoading}>
          {isLoading ? 'Accepting...' : 'Accept request'}
        </Button>
      </div>
    );
  }

  return <Badge variant="outline">Video</Badge>;
}
