import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getErrorMessage } from '@/lib/errors';
import { SlotPicker } from '@/features/bookings/components/slot-picker';
import { BookingRow, useMoveBookingMutation, useUpdateBookingDetailsMutation } from '@/services/api';

const schema = z.object({
  patientName: z.string().trim().min(2, 'Enter the patient name').max(120),
  patientPhone: z.string().trim().max(30),
  patientEmail: z
    .string()
    .trim()
    .refine((v) => v === '' || z.email().safeParse(v).success, 'Enter a valid email'),
  reason: z.string().trim().max(500),
});
type FormValues = z.infer<typeof schema>;

// Corrects a booking: the patient's details and reason, and moving it to another open time. The status is changed
// from the status control, which asks for confirmation.
export function EditBookingDialog({ booking, onOpenChange }: { booking: BookingRow | null; onOpenChange: (open: boolean) => void }) {
  const [updateDetails, detailsState] = useUpdateBookingDetailsMutation();
  const [moveBooking, moveState] = useMoveBookingMutation();
  const [slot, setSlot] = useState<string | null>(null);
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { patientName: '', patientPhone: '', patientEmail: '', reason: '' } });

  useEffect(() => {
    if (booking) {
      form.reset({
        patientName: booking.patientName,
        patientPhone: booking.patientPhone ?? '',
        patientEmail: booking.patientEmail ?? '',
        reason: booking.reason ?? '',
      });
    }
    setSlot(null);
    // Only reopen the form when the booking changes, not on every refetch of the same booking.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking?.id]);

  async function saveDetails(values: FormValues) {
    if (!booking) return;
    try {
      await updateDetails({
        id: booking.id,
        patientName: values.patientName,
        patientPhone: values.patientPhone || null,
        patientEmail: values.patientEmail || null,
        reason: values.reason || null,
      }).unwrap();
      toast.success('Details saved');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  async function saveTime() {
    if (!booking || !slot) return;
    try {
      await moveBooking({ id: booking.id, startUtc: slot }).unwrap();
      toast.success('Booking moved');
      setSlot(null);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  const canMove = booking?.status === 'confirmed';

  return (
    <Dialog open={booking !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        {booking && (
          <>
            <DialogHeader>
              <DialogTitle>Edit booking</DialogTitle>
              <DialogDescription>
                {booking.doctor.displayName} · {booking.visitType === 'video' ? 'Video' : 'In person'}
              </DialogDescription>
            </DialogHeader>

            <section className="space-y-4">
              <h3 className="font-semibold">Patient details</h3>
              <form className="grid gap-4 sm:grid-cols-2" onSubmit={form.handleSubmit(saveDetails)}>
                <div className="space-y-2">
                  <Label htmlFor="edit-name">Patient name</Label>
                  <Input id="edit-name" {...form.register('patientName')} />
                  {form.formState.errors.patientName && <p className="text-xs text-destructive">{form.formState.errors.patientName.message}</p>}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-phone">Phone</Label>
                  <Input id="edit-phone" {...form.register('patientPhone')} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-email">Email</Label>
                  <Input id="edit-email" type="email" {...form.register('patientEmail')} />
                  {form.formState.errors.patientEmail && <p className="text-xs text-destructive">{form.formState.errors.patientEmail.message}</p>}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-reason">Reason</Label>
                  <Input id="edit-reason" {...form.register('reason')} />
                </div>
                <div className="flex justify-end sm:col-span-2">
                  <Button type="submit" disabled={detailsState.isLoading || !form.formState.isDirty}>
                    {detailsState.isLoading ? 'Saving...' : 'Save details'}
                  </Button>
                </div>
              </form>
            </section>

            <section className="space-y-4 border-t pt-5">
              <div>
                <h3 className="font-semibold">Move to another time</h3>
                <p className="text-sm text-muted-foreground">
                  {canMove
                    ? 'Pick an open time. The patient keeps the same doctor and visit type.'
                    : 'Only confirmed bookings can be moved.'}
                </p>
              </div>
              {canMove && (
                <>
                  <SlotPicker doctorId={booking.doctor.id} value={slot} onChange={(s) => setSlot(s.startUtc)} />
                  <div className="flex justify-end">
                    <Button onClick={saveTime} disabled={!slot || moveState.isLoading}>
                      {moveState.isLoading ? 'Moving...' : 'Move booking'}
                    </Button>
                  </div>
                </>
              )}
            </section>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
