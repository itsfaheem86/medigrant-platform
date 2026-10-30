import { BookingStatusSelect } from '@/components/booking-status-select';
import { JoinCallButton } from '@/components/join-call-button';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { getErrorMessage } from '@/lib/errors';
import { timezoneLabel } from '@/lib/timezone';
import { Pencil, Receipt } from 'lucide-react';
import { BookingRow, Role, useAcceptVideoMutation, useMeQuery } from '@/services/api';
import { toast } from 'sonner';


// Details for one booking, with the status, and the video actions for the doctor. Times are read in the timezone the
// booking was made in, which can differ from the hospital's current one.
export function BookingDialog({
  booking,
  role,
  onOpenChange,
  onEdit,
  onReceipt,
}: {
  booking: BookingRow | null;
  role: Role;
  onOpenChange: (open: boolean) => void;
  // The calendar page opens the edit and receipt dialogs, so this one closes first and they never stack.
  onEdit?: (booking: BookingRow) => void;
  onReceipt?: (bookingId: string) => void;
}) {
  const [acceptVideo, acceptState] = useAcceptVideoMutation();
  const canChange = role !== 'owner';
  const canBook = role !== 'owner';
  const isDoctor = role === 'doctor';
  // Times show in the signed-in person's own timezone. The booking keeps its own zone, shown below.
  const { data: me } = useMeQuery();
  const zone = me?.timezone ?? booking?.timezone ?? 'UTC';

  async function onAccept() {
    if (!booking) return;
    try {
      await acceptVideo(booking.id).unwrap();
      toast.success('Patient can join the call now');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  const start = booking ? new Date(booking.startUtc) : null;
  const end = booking ? new Date(booking.endUtc) : null;

  return (
    <Dialog open={booking !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        {booking && start && end && (
          <>
            <DialogHeader>
              <DialogTitle>{booking.patientName}</DialogTitle>
              <DialogDescription>
                {start.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', timeZone: zone })} ·{' '}
                {start.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', timeZone: zone })}–
                {end.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', timeZone: zone })}
              </DialogDescription>
            </DialogHeader>

            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Doctor</dt>
              <dd>{booking.doctor.displayName}</dd>
              <dt className="text-muted-foreground">Time zone</dt>
              <dd>{timezoneLabel(zone, start)}</dd>
              {zone !== booking.timezone && (
                <>
                  <dt className="text-muted-foreground">Booked in</dt>
                  <dd>{timezoneLabel(booking.timezone, start)}</dd>
                </>
              )}
              <dt className="text-muted-foreground">Visit</dt>
              <dd>
                <Badge variant="outline">{booking.visitType === 'video' ? 'Video' : 'In person'}</Badge>
              </dd>
              <dt className="text-muted-foreground">Contact</dt>
              <dd>{booking.patientEmail ?? booking.patientPhone ?? '-'}</dd>
              <dt className="text-muted-foreground">Booked by</dt>
              <dd className="capitalize">{booking.source}</dd>
              {booking.reason && (
                <>
                  <dt className="text-muted-foreground">Reason</dt>
                  <dd>{booking.reason}</dd>
                </>
              )}
            </dl>

            {booking.visitType === 'video' && (
              <div className="rounded-lg border p-3 text-sm">
                {isDoctor && booking.status === 'confirmed' && booking.videoRoom ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <JoinCallButton href={`/visits/${booking.id}`} />
                    {booking.videoRequestedAt && !booking.videoAcceptedAt && (
                      <Button size="sm" variant="outline" onClick={onAccept} disabled={acceptState.isLoading}>
                        Accept request
                      </Button>
                    )}
                  </div>
                ) : booking.videoAcceptedAt && booking.videoRoom ? (
                  isDoctor ? (
                    <JoinCallButton href={`/visits/${booking.id}`} />
                  ) : (
                    <span className="text-muted-foreground">Accepted by the doctor</span>
                  )
                ) : booking.videoRequestedAt ? (
                  isDoctor ? (
                    <Button size="sm" onClick={onAccept} disabled={acceptState.isLoading}>
                      Accept request
                    </Button>
                  ) : (
                    <span className="text-muted-foreground">Patient asked to join</span>
                  )
                ) : (
                  <span className="text-muted-foreground">No join request yet</span>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">Status</span>
              {canChange ? (
                <BookingStatusSelect booking={booking} triggerClassName="w-44" />
              ) : (
                <Badge variant="outline" className="capitalize">{booking.status}</Badge>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
              {canBook && onEdit && (
                <Button variant="outline" size="sm" onClick={() => onEdit(booking)}>
                  <Pencil /> Edit booking
                </Button>
              )}
              {onReceipt && (
                <Button variant="outline" size="sm" onClick={() => onReceipt(booking.id)}>
                  <Receipt /> Receipt
                </Button>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
