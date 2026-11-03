import { Ban, CheckCheck, CircleCheck, Hourglass, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { getErrorMessage } from '@/lib/errors';
import { BookingRow, useUpdateBookingMutation } from '@/services/api';

type Status = BookingRow['status'];

const STATUSES: Status[] = ['confirmed', 'completed', 'cancelled'];
// A card booking waiting for its payment is confirmed by the payment. Staff can only cancel it.
const WAITING_STATUSES: Status[] = ['pending_payment', 'cancelled'];
const STATUS_META: Record<Status, { label: string; icon: LucideIcon; iconClass: string; hint: string }> = {
  confirmed: { label: 'Confirmed', icon: CircleCheck, iconClass: 'text-teal-600', hint: 'The patient keeps this slot.' },
  completed: { label: 'Completed', icon: CheckCheck, iconClass: 'text-slate-500', hint: 'Marks the visit as done.' },
  cancelled: { label: 'Cancelled', icon: Ban, iconClass: 'text-rose-600', hint: 'Cancels the booking and frees the slot.' },
  pending_payment: { label: 'Awaiting payment', icon: Hourglass, iconClass: 'text-amber-600', hint: 'Held while the patient pays by card.' },
};

// Status picker with an icon per status. Picking a new status asks for confirmation before it is saved.
export function BookingStatusSelect({
  booking,
  disabled,
  triggerClassName,
}: {
  booking: Pick<BookingRow, 'id' | 'status' | 'patientName'>;
  disabled?: boolean;
  triggerClassName?: string;
}) {
  const [updateBooking, { isLoading }] = useUpdateBookingMutation();
  const [pending, setPending] = useState<Status | null>(null);

  async function confirmChange() {
    if (!pending) return;
    try {
      await updateBooking({ id: booking.id, status: pending }).unwrap();
      toast.success(`Booking marked ${pending}`);
      setPending(null);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  const next = pending ? STATUS_META[pending] : null;

  return (
    <>
      <Select value={booking.status} onValueChange={(v) => setPending(v as Status)} disabled={disabled || isLoading}>
        <SelectTrigger size="sm" className={triggerClassName}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {(booking.status === 'pending_payment' ? WAITING_STATUSES : STATUSES).map((s) => {
            const meta = STATUS_META[s];
            return (
              <SelectItem key={s} value={s}>
                <span className="flex items-center gap-2">
                  <meta.icon className={`size-4 ${meta.iconClass}`} />
                  {meta.label}
                </span>
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>

      <Dialog open={pending !== null} onOpenChange={(open) => !open && !isLoading && setPending(null)}>
        <DialogContent>
          {pending && next && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <next.icon className={`size-5 ${next.iconClass}`} />
                  Change status to {next.label}?
                </DialogTitle>
                <DialogDescription>
                  {booking.patientName}. {next.hint}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setPending(null)} disabled={isLoading}>
                  Cancel
                </Button>
                <Button
                  variant={pending === 'cancelled' ? 'destructive' : 'default'}
                  onClick={confirmChange}
                  disabled={isLoading}
                >
                  Confirm
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
