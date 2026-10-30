import { Ban, CheckCheck } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { getErrorMessage } from '@/lib/errors';
import { BookingRow, useUpdateBookingMutation } from '@/services/api';

// One-click Complete and Cancel for a confirmed booking. Each asks first, the same as the status control does.
export function BookingQuickActions({
  booking,
  size = 'sm',
}: {
  booking: Pick<BookingRow, 'id' | 'status' | 'patientName'>;
  size?: 'sm' | 'default' | 'lg';
}) {
  const [updateBooking, { isLoading }] = useUpdateBookingMutation();
  const [pending, setPending] = useState<'completed' | 'cancelled' | null>(null);

  if (booking.status !== 'confirmed') return null;

  async function confirm() {
    if (!pending) return;
    try {
      await updateBooking({ id: booking.id, status: pending }).unwrap();
      toast.success(pending === 'completed' ? 'Visit marked completed' : 'Booking cancelled');
      setPending(null);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  const cancelling = pending === 'cancelled';

  return (
    <>
      <Button variant="outline" size={size} onClick={() => setPending('completed')}>
        <CheckCheck /> Complete
      </Button>
      <Button
        variant="outline"
        size={size}
        className="border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
        onClick={() => setPending('cancelled')}
      >
        <Ban /> Cancel
      </Button>

      <Dialog open={pending !== null} onOpenChange={(open) => !open && !isLoading && setPending(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{cancelling ? `Cancel ${booking.patientName}'s booking?` : `Mark ${booking.patientName}'s visit as completed?`}</DialogTitle>
            <DialogDescription>
              {cancelling ? 'The slot is freed, so it can be booked again.' : 'The visit is recorded as done.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPending(null)} disabled={isLoading}>
              Keep it
            </Button>
            <Button variant={cancelling ? 'destructive' : 'default'} onClick={confirm} disabled={isLoading}>
              {isLoading ? 'Saving...' : cancelling ? 'Cancel booking' : 'Mark completed'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
