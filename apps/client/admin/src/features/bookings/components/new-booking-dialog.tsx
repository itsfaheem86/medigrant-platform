import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { getErrorMessage } from '@/lib/errors';
import { formatMoney } from '@/lib/money';
import { SlotPicker } from '@/features/bookings/components/slot-picker';
import { useBookableDoctorsQuery, useCreateBookingMutation, useHospitalProfileQuery } from '@/services/api';

const optionalEmail = z
  .string()
  .trim()
  .refine((v) => v === '' || z.email().safeParse(v).success, 'Enter a valid email');

const schema = z.object({
  doctorId: z.string().min(1, 'Choose a doctor'),
  visitType: z.enum(['in_person', 'video']),
  startUtc: z.string().min(1, 'Pick an open time'),
  patientName: z.string().trim().min(2, 'Enter the patient name').max(120),
  patientPhone: z.string().trim().max(30),
  patientEmail: optionalEmail,
  reason: z.string().trim().max(500),
});
type FormValues = z.infer<typeof schema>;

const EMPTY: FormValues = {
  doctorId: '',
  visitType: 'in_person',
  startUtc: '',
  patientName: '',
  patientPhone: '',
  patientEmail: '',
  reason: '',
};

// Front desk books a patient in. Doctors come from the hospital; times come from the same slots the patient site uses.
export function NewBookingDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { data: doctors = [] } = useBookableDoctorsQuery();
  const { data: hospital } = useHospitalProfileQuery();
  const [createBooking, state] = useCreateBookingMutation();
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: EMPTY });

  const doctorId = form.watch('doctorId');
  const doctor = doctors.find((d) => d.id === doctorId);
  const visitOptions = [
    ...(doctor?.offersInPerson !== false ? [{ value: 'in_person', label: 'In person' }] : []),
    ...(doctor?.offersVideo ? [{ value: 'video', label: 'Video' }] : []),
  ];

  useEffect(() => {
    if (!open) form.reset(EMPTY);
  }, [open, form]);

  // A doctor sees only their own schedule, so it is chosen for them.
  useEffect(() => {
    if (open && doctors.length === 1 && !form.getValues('doctorId')) {
      const only = doctors[0];
      form.setValue('doctorId', only.id);
      form.setValue('visitType', only.offersInPerson ? 'in_person' : 'video');
    }
  }, [open, doctors, form]);

  async function save(values: FormValues) {
    try {
      await createBooking({
        doctorId: values.doctorId,
        startUtc: values.startUtc,
        visitType: values.visitType,
        patientName: values.patientName,
        patientPhone: values.patientPhone || undefined,
        patientEmail: values.patientEmail || undefined,
        reason: values.reason || undefined,
      }).unwrap();
      toast.success(`Booked ${values.patientName}`);
      onOpenChange(false);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New booking</DialogTitle>
          <DialogDescription>Book a patient in. Only open times can be chosen.</DialogDescription>
        </DialogHeader>

        <form className="space-y-5" onSubmit={form.handleSubmit(save)}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Doctor</Label>
              <Controller
                control={form.control}
                name="doctorId"
                render={({ field }) => (
                  <Select
                    value={field.value || undefined}
                    // With one bookable doctor (a doctor booking their own schedule) there is nothing to choose.
                    disabled={doctors.length <= 1}
                    onValueChange={(v) => {
                      field.onChange(v);
                      form.setValue('startUtc', '');
                      const next = doctors.find((d) => d.id === v);
                      form.setValue('visitType', next?.offersInPerson === false ? 'video' : 'in_person');
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Choose a doctor" />
                    </SelectTrigger>
                    <SelectContent>
                      {doctors.map((d) => (
                        <SelectItem key={d.id} value={d.id}>
                          {d.displayName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {form.formState.errors.doctorId && <p className="text-xs text-destructive">{form.formState.errors.doctorId.message}</p>}
            </div>

            <div className="space-y-2">
              <Label>Visit</Label>
              <Controller
                control={form.control}
                name="visitType"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange} disabled={!doctor}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {visitOptions.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Time</Label>
            <Controller
              control={form.control}
              name="startUtc"
              render={({ field }) => (
                <SlotPicker doctorId={doctorId} value={field.value || null} onChange={(slot) => field.onChange(slot.startUtc)} />
              )}
            />
            {form.formState.errors.startUtc && <p className="text-xs text-destructive">{form.formState.errors.startUtc.message}</p>}
          </div>

          {doctor && (
            <div className="rounded-lg border bg-muted/40 p-3 text-sm">
              {doctor.feeCents > 0 ? (
                <p>
                  Fee <span className="font-medium tabular-nums">{formatMoney(doctor.feeCents, hospital?.currency ?? 'usd')}</span>, paid in
                  cash at the desk. The fee is set per doctor, under Staff &amp; doctors, Booking rules.
                </p>
              ) : (
                <p>No fee: this visit is free.</p>
              )}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="patientName">Patient name</Label>
              <Input id="patientName" {...form.register('patientName')} />
              {form.formState.errors.patientName && <p className="text-xs text-destructive">{form.formState.errors.patientName.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="patientPhone">Phone (optional)</Label>
              <Input id="patientPhone" {...form.register('patientPhone')} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="patientEmail">Email (optional)</Label>
              <Input id="patientEmail" type="email" {...form.register('patientEmail')} />
              {form.formState.errors.patientEmail && <p className="text-xs text-destructive">{form.formState.errors.patientEmail.message}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="reason">Reason (optional)</Label>
              <Input id="reason" {...form.register('reason')} />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={state.isLoading}>
              Cancel
            </Button>
            <Button type="submit" disabled={state.isLoading}>
              {state.isLoading ? 'Booking...' : 'Book patient'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
