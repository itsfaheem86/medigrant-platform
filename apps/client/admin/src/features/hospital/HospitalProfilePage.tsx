import { zodResolver } from '@hookform/resolvers/zod';
import { Clock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { PageHeader } from '@/components/page-header';
import { TimezoneCombobox } from '@/components/timezone-combobox';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { getErrorMessage } from '@/lib/errors';
import { timezoneLabel } from '@/lib/timezone';
import { LogoUploader } from '@/features/hospital/components/logo-uploader';
import { useHospitalProfileQuery, useUpdateHospitalMutation } from '@/services/api';

const schema = z.object({
  name: z.string().trim().min(2, 'Enter the hospital name').max(120),
  address: z.string().trim().max(255, 'Keep the address under 255 characters'),
  timezone: z.string().min(1, 'Pick a timezone'),
  currency: z.string().min(3),
});

// The currencies the API accepts for doctor fees. Existing bookings keep the currency they were made in.
const CURRENCIES = ['usd', 'aud', 'nzd', 'cad', 'gbp', 'eur', 'sgd', 'inr'];
type FormValues = z.infer<typeof schema>;

// The hospital's public details: logo, name, address and timezone. A timezone change asks for confirmation first.
export function HospitalProfilePage() {
  const { data: hospital, isLoading } = useHospitalProfileQuery();
  const [updateHospital, state] = useUpdateHospitalMutation();
  const [pending, setPending] = useState<FormValues | null>(null);
  const [originsText, setOriginsText] = useState('');
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { name: '', address: '', timezone: '', currency: 'usd' } });

  useEffect(() => {
    if (hospital) form.reset({ name: hospital.name, address: hospital.address ?? '', timezone: hospital.timezone, currency: hospital.currency });
  }, [hospital, form]);

  useEffect(() => {
    // An older API may not send the list yet, so treat it as empty.
    if (hospital) setOriginsText((hospital.allowedOrigins ?? []).join('\n'));
  }, [hospital]);

  // The website list is saved on its own. The API needs the hospital's current details with it, so they are sent unchanged.
  async function saveOrigins() {
    if (!hospital) return;
    const allowedOrigins = originsText.split('\n').map((line) => line.trim()).filter(Boolean);
    try {
      await updateHospital({
        name: hospital.name,
        address: hospital.address ?? '',
        timezone: hospital.timezone,
        currency: hospital.currency,
        allowedOrigins,
      }).unwrap();
      toast.success('Websites saved');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  async function save(values: FormValues) {
    try {
      await updateHospital(values).unwrap();
      toast.success('Hospital updated');
      setPending(null);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  // A new timezone changes how working hours and new bookings are read, so it is confirmed before it is saved.
  function onSubmit(values: FormValues) {
    if (hospital && values.timezone !== hospital.timezone) {
      setPending(values);
      return;
    }
    save(values);
  }

  if (isLoading || !hospital) {
    return <Skeleton className="h-64 max-w-2xl" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Hospital" description="How your hospital is named, where it is, and which clock it runs on." />

      <Card className="max-w-2xl">
        <form onSubmit={form.handleSubmit(onSubmit)}>
          <CardHeader>
            <CardTitle>Hospital details</CardTitle>
            <CardDescription>Patients see this name and address when they book.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <LogoUploader name={hospital.name} logoUrl={hospital.logoUrl} />

            <div className="space-y-2">
              <Label htmlFor="name">Hospital name</Label>
              <Input id="name" {...form.register('name')} />
              {form.formState.errors.name && <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="address">Address</Label>
              <Input id="address" placeholder="Street, city" {...form.register('address')} />
              {form.formState.errors.address && <p className="text-xs text-destructive">{form.formState.errors.address.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="timezone">Time zone</Label>
              <Controller
                control={form.control}
                name="timezone"
                render={({ field }) => <TimezoneCombobox id="timezone" value={field.value} onChange={field.onChange} />}
              />
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Clock className="size-3" /> Now: {timezoneLabel(hospital.timezone)}. Existing bookings keep the time they were made in.
              </p>
              {form.formState.errors.timezone && <p className="text-xs text-destructive">{form.formState.errors.timezone.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="currency">Currency for consultation fees</Label>
              <Controller
                control={form.control}
                name="currency"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="currency" className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CURRENCIES.map((c) => (
                        <SelectItem key={c} value={c}>{c.toUpperCase()}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              <p className="text-xs text-muted-foreground">Existing bookings keep the price and currency they were booked at.</p>
            </div>
          </CardContent>
          <CardFooter className="justify-end">
            <Button type="submit" disabled={state.isLoading || !form.formState.isDirty}>
              {state.isLoading ? 'Saving...' : 'Save'}
            </Button>
          </CardFooter>
        </form>
      </Card>

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>Website assistant</CardTitle>
          <CardDescription>
            Add the assistant to your clinic website with this snippet. It works on the Pro plan, and only on the websites listed below.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <pre className="overflow-x-auto rounded-md bg-muted p-3 text-xs">{`<script src="https://medigrant-chat.pages.dev/medigrant-chat.js"
  data-hospital-key="${hospital.publicKey}"
  data-api="https://medigrant-api.itsfaheem.com/api"></script>`}</pre>

          <div className="space-y-2">
            <Label htmlFor="origins">Websites allowed to show the assistant (one per line)</Label>
            <Textarea
              id="origins"
              rows={4}
              placeholder={'https://clinic.example\nhttp://localhost:4100'}
              value={originsText}
              onChange={(e) => setOriginsText(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">Use the full address, starting with https://. Add the sample page's http://localhost:4100 for testing.</p>
          </div>
        </CardContent>
        <CardFooter className="justify-end">
          <Button onClick={saveOrigins} disabled={state.isLoading}>
            {state.isLoading ? 'Saving...' : 'Save websites'}
          </Button>
        </CardFooter>
      </Card>

      <Dialog open={pending !== null} onOpenChange={(open) => !open && !state.isLoading && setPending(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change time zone?</DialogTitle>
            <DialogDescription>
              The hospital moves from {timezoneLabel(hospital.timezone)} to {pending && timezoneLabel(pending.timezone)}.
            </DialogDescription>
          </DialogHeader>
          <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
            <li>Existing bookings keep the time they were made in. Nothing already booked moves.</li>
            <li>Working hours are kept as the same clock times, so they now mean local hours in the new zone.</li>
            <li>Patients see open slots in the new zone from now on.</li>
          </ul>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPending(null)} disabled={state.isLoading}>
              Cancel
            </Button>
            <Button disabled={state.isLoading} onClick={() => pending && save(pending)}>
              {state.isLoading ? 'Saving...' : 'Change time zone'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
