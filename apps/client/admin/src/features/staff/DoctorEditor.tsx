import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useUrlTab } from '@/hooks/use-url-tab';
import { DateOverrides } from '@/features/staff/DateOverrides';
import { useSlugCheck } from '@/features/staff/hooks/use-slug-check';
import { getErrorMessage } from '@/lib/errors';
import { timezoneLabel } from '@/lib/timezone';
import {
  DoctorDetail,
  useDoctorQuery,
  useMeQuery,
  useSetDoctorSpecialtiesMutation,
  useSetWorkingHoursMutation,
  useSpecialtiesQuery,
  useUpdateDoctorMutation,
  WorkingWindow,
} from '@/services/api';
import { SlugHint } from '@/features/staff/components/staff-slug-hint';
import { NumberField } from '@/features/staff/components/number-field';
import { settingsSchema, type SettingsValues } from '@/features/staff/settings-schema';

// The doctor's schedule in four tabs: who patients see, what they can book, the weekly hours, and the exceptions to
// them. One form and one Save button cover all the tabs. The public photo is on the doctor's profile page, not here.

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
// The API uses 0 = Sunday. The list above starts on Monday, so map between the two.
const WEEKDAY_OF_ROW = [1, 2, 3, 4, 5, 6, 0];

type DayRow = { enabled: boolean; start: string; end: string };

const toHHMM = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const toMinutes = (value: string) => {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
};

function rowsFrom(windows: WorkingWindow[]): { rows: DayRow[]; extra: boolean } {
  let extra = false;
  const rows = WEEKDAY_OF_ROW.map((weekday) => {
    const day = windows.filter((w) => w.weekday === weekday);
    if (day.length > 1) extra = true;
    const first = day[0];
    return {
      enabled: day.length > 0,
      start: first ? toHHMM(first.startMinute) : '09:00',
      end: first ? toHHMM(first.endMinute) : '17:00',
    };
  });
  return { rows, extra };
}

const DOCTOR_TABS = ['profile', 'booking', 'hours', 'exceptions'] as const;
type DoctorTab = (typeof DOCTOR_TABS)[number];

export function DoctorEditor({ doctorId }: { doctorId: string }) {
  const [tab, setTab] = useUrlTab('doctorTab', DOCTOR_TABS, 'profile');
  const { data, isLoading, error } = useDoctorQuery(doctorId);
  const { data: me } = useMeQuery();
  const [updateDoctor, updateState] = useUpdateDoctorMutation();
  const [setHours, hoursState] = useSetWorkingHoursMutation();
  const { data: catalog = [] } = useSpecialtiesQuery();
  const [setSpecialties] = useSetDoctorSpecialtiesMutation();
  const [specialtyIds, setSpecialtyIds] = useState<string[]>([]);
  const [rows, setRows] = useState<DayRow[]>(rowsFrom([]).rows);
  const [hasExtraWindows, setHasExtraWindows] = useState(false);
  const canSetFee = me?.role === 'hospital_admin' || me?.role === 'manager';

  const form = useForm<SettingsValues>({ resolver: zodResolver(settingsSchema) });
  const slugValue = form.watch('slug') ?? '';
  const slugStatus = useSlugCheck(doctorId, slugValue, data?.slug ?? '');

  useEffect(() => {
    if (!data) return;
    applyDoctor(data);
    // applyDoctor only reads `data`, so it is safe to leave out of the deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  function applyDoctor(d: DoctorDetail) {
    form.reset({
      displayName: d.displayName,
      slug: d.slug,
      durationMinutes: d.durationMinutes,
      slotIntervalMinutes: d.slotIntervalMinutes,
      bufferMinutes: d.bufferMinutes,
      minNoticeMinutes: d.minNoticeMinutes,
      fee: d.feeCents / 100,
      offersInPerson: d.offersInPerson,
      offersVideo: d.offersVideo,
    });
    const built = rowsFrom(d.workingHours);
    setRows(built.rows);
    setHasExtraWindows(built.extra);
    setSpecialtyIds(d.specialties.map((s) => s.specialty.id));
  }

  function updateRow(index: number, patch: Partial<DayRow>) {
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  async function save(values: SettingsValues) {
    if (slugStatus === 'taken') {
      toast.error('That profile link is already in use. Choose another.');
      return;
    }
    const windows = rows.flatMap((row, index) =>
      row.enabled
        ? [{ weekday: WEEKDAY_OF_ROW[index], startMinute: toMinutes(row.start), endMinute: toMinutes(row.end) }]
        : [],
    );
    // The hospital sets fees. A doctor's own save leaves the fee as it is (the API refuses a doctor's change).
    // Start times follow the appointment length. The form no longer has a separate interval.
    const { fee, ...rest } = values;
    const settings = { ...rest, slotIntervalMinutes: values.durationMinutes };
    const feeCents = Math.round(fee * 100);
    try {
      await updateDoctor({ id: doctorId, ...settings, ...(canSetFee ? { feeCents } : {}) }).unwrap();
      await setHours({ doctorId, windows }).unwrap();
      await setSpecialties({ doctorId, specialtyIds }).unwrap();
      setHasExtraWindows(false);
      toast.success('Schedule saved');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-10" />
        <Skeleton className="h-10" />
        <Skeleton className="h-40" />
      </div>
    );
  }
  if (error || !data) {
    return <Alert variant="destructive"><AlertDescription>{getErrorMessage(error)}</AlertDescription></Alert>;
  }

  const saving = updateState.isLoading || hoursState.isLoading;
  const currency = data.hospital.currency.toUpperCase();
  // Working hours are always in the hospital's timezone, whatever timezone the person has chosen for themselves.
  const timezone = me?.hospitalTimezone ? timezoneLabel(me.hospitalTimezone) : 'the hospital timezone';

  return (
    <form className="flex flex-col gap-6" onSubmit={form.handleSubmit(save)}>
      <Tabs value={tab} onValueChange={(v) => setTab(v as DoctorTab)}>
        <TabsList className="w-full justify-start overflow-x-auto overflow-y-hidden">
          <TabsTrigger value="profile">Public profile</TabsTrigger>
          <TabsTrigger value="booking">Booking rules</TabsTrigger>
          <TabsTrigger value="hours">Weekly hours</TabsTrigger>
          <TabsTrigger value="exceptions">Date exceptions</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="mt-5 space-y-5">
          <p className="text-sm text-muted-foreground">How patients find and recognize this doctor.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="displayName">Public name</Label>
              <Input id="displayName" {...form.register('displayName')} />
              {form.formState.errors.displayName && (
                <p className="text-xs text-destructive">{form.formState.errors.displayName.message}</p>
              )}
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="slug">Profile link</Label>
              <div className="flex items-center overflow-hidden rounded-md border bg-background focus-within:ring-2 focus-within:ring-ring">
                <span className="shrink-0 border-r bg-muted px-3 py-2 text-sm text-muted-foreground">/doctors/</span>
                <input
                  id="slug"
                  className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm outline-none"
                  autoComplete="off"
                  {...form.register('slug')}
                />
              </div>
              <SlugHint status={slugStatus} />
              {form.formState.errors.slug && (
                <p className="text-xs text-destructive">{form.formState.errors.slug.message}</p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <Label>Specialties</Label>
            <p className="text-xs text-muted-foreground">Patients and the booking assistant find this doctor under these.</p>
            {catalog.length === 0 ? (
              <p className="text-sm text-muted-foreground">No specialties are set up yet. Ask Medigrant to add them.</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {catalog.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={specialtyIds.includes(s.id)}
                      onChange={(e) =>
                        setSpecialtyIds((current) =>
                          e.target.checked ? [...current, s.id] : current.filter((id) => id !== s.id),
                        )
                      }
                    />
                    {s.name}
                  </label>
                ))}
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="booking" className="mt-5 space-y-5">
          <p className="text-sm text-muted-foreground">What patients can book, and how the slots are spaced.</p>
          <div className="divide-y rounded-lg border">
            <div className="flex items-center justify-between gap-4 p-4">
              <Label htmlFor="offersInPerson">In-person visits at the hospital</Label>
              <Switch id="offersInPerson" checked={form.watch('offersInPerson')} onCheckedChange={(v) => form.setValue('offersInPerson', v, { shouldDirty: true })} />
            </div>
            <div className="flex items-center justify-between gap-4 p-4">
              <Label htmlFor="offersVideo">Video visits (join from the patient&apos;s account)</Label>
              <Switch id="offersVideo" checked={form.watch('offersVideo')} onCheckedChange={(v) => form.setValue('offersVideo', v, { shouldDirty: true })} />
            </div>
          </div>
          {form.formState.errors.offersVideo && <p className="text-xs text-destructive">{form.formState.errors.offersVideo.message}</p>}

          <div className="grid gap-4 sm:grid-cols-2">
            <NumberField id="durationMinutes" label="Appointment length (min)" form={form} />
            <NumberField id="bufferMinutes" label="Gap around each appointment (min)" form={form} />
            <NumberField id="minNoticeMinutes" label="Minimum notice (min)" form={form} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="fee">Consultation fee ({currency})</Label>
            <Input id="fee" type="number" min={0} step="0.01" disabled={!canSetFee} {...form.register('fee', { valueAsNumber: true })} />
            <p className="text-xs text-muted-foreground">
              {canSetFee
                ? 'Patients pay this when they book: by card online, or at the desk. Set 0 for free visits.'
                : 'Set by the hospital admin.'}
            </p>
            {form.formState.errors.fee && <p className="text-xs text-destructive">{form.formState.errors.fee.message}</p>}
          </div>
        </TabsContent>

        <TabsContent value="hours" className="mt-5 space-y-5">
          <p className="text-sm text-muted-foreground">When patients can book you. Times are in {timezone}.</p>
          {hasExtraWindows && (
            <Alert>
              <AlertDescription>
                Some days had more than one window. Saving replaces them with one window per day.
              </AlertDescription>
            </Alert>
          )}
          <div className="divide-y rounded-lg border">
            {DAYS.map((name, index) => (
              <div key={name} className="flex flex-wrap items-center gap-3 p-4">
                <div className="flex w-32 items-center gap-3">
                  <Switch
                    id={`day-${index}`}
                    checked={rows[index].enabled}
                    onCheckedChange={(checked) => updateRow(index, { enabled: checked })}
                  />
                  <Label htmlFor={`day-${index}`} className="text-sm">{name}</Label>
                </div>
                <Input
                  type="time"
                  aria-label={`${name} start`}
                  disabled={!rows[index].enabled}
                  value={rows[index].start}
                  onChange={(e) => updateRow(index, { start: e.target.value })}
                  className="w-32"
                />
                <span className="text-sm text-muted-foreground">to</span>
                <Input
                  type="time"
                  aria-label={`${name} end`}
                  disabled={!rows[index].enabled}
                  value={rows[index].end}
                  onChange={(e) => updateRow(index, { end: e.target.value })}
                  className="w-32"
                />
              </div>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="exceptions" className="mt-5">
          <DateOverrides doctorId={doctorId} overrides={data.dateOverrides} />
        </TabsContent>
      </Tabs>

      <div className="sticky bottom-0 -mx-4 flex justify-end border-t bg-background/95 px-4 py-3 backdrop-blur">
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving...' : 'Save changes'}
        </Button>
      </div>
    </form>
  );
}
