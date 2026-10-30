import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DateOverrides } from '@/features/staff/DateOverrides';
import { useSlugCheck } from '@/features/staff/hooks/use-slug-check';
import { getErrorMessage } from '@/lib/errors';
import { timezoneLabel } from '@/lib/timezone';
import {
  DoctorDetail,
  useDoctorQuery,
  useMeQuery,
  useSetWorkingHoursMutation,
  useUpdateDoctorMutation,
  WorkingWindow,
} from '@/services/api';
import { SlugHint } from '@/features/staff/components/staff-slug-hint';
import { NumberField } from '@/features/staff/components/number-field';
import { settingsSchema, type SettingsValues } from '@/features/staff/settings-schema';

// The doctor's schedule, split into tabs so each setting has room. One form and one Save button cover all the tabs.
// The public photo is on the doctor's profile page, not here.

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

export function DoctorEditor({ doctorId }: { doctorId: string }) {
  const { data, isLoading, error } = useDoctorQuery(doctorId);
  const { data: me } = useMeQuery();
  const [updateDoctor, updateState] = useUpdateDoctorMutation();
  const [setHours, hoursState] = useSetWorkingHoursMutation();
  const [rows, setRows] = useState<DayRow[]>(rowsFrom([]).rows);
  const [hasExtraWindows, setHasExtraWindows] = useState(false);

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
      offersInPerson: d.offersInPerson,
      offersVideo: d.offersVideo,
    });
    const built = rowsFrom(d.workingHours);
    setRows(built.rows);
    setHasExtraWindows(built.extra);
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
    try {
      await updateDoctor({ id: doctorId, ...values }).unwrap();
      await setHours({ doctorId, windows }).unwrap();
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

  return (
    <form className="space-y-6" onSubmit={form.handleSubmit(save)}>
      <Tabs defaultValue="appointments">
        <TabsList className="w-full justify-start overflow-x-auto overflow-y-hidden">
          <TabsTrigger value="appointments">Appointments</TabsTrigger>
          <TabsTrigger value="visits">Visit types</TabsTrigger>
          <TabsTrigger value="hours">Weekly hours</TabsTrigger>
          <TabsTrigger value="exceptions">Date exceptions</TabsTrigger>
        </TabsList>

        <TabsContent value="appointments" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Appointments</CardTitle>
              <CardDescription>What patients see and how slots are spaced.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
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
              <NumberField id="durationMinutes" label="Appointment length (min)" form={form} />
              <NumberField id="slotIntervalMinutes" label="New slot every (min)" form={form} />
              <NumberField id="bufferMinutes" label="Gap around each appointment (min)" form={form} />
              <NumberField id="minNoticeMinutes" label="Minimum notice (min)" form={form} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="visits" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Visit types</CardTitle>
              <CardDescription>Patients can book the visit types you offer. Offer at least one.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between gap-4">
                <Label htmlFor="offersInPerson">In-person visits at the hospital</Label>
                <Switch id="offersInPerson" checked={form.watch('offersInPerson')} onCheckedChange={(v) => form.setValue('offersInPerson', v, { shouldDirty: true })} />
              </div>
              <div className="flex items-center justify-between gap-4">
                <Label htmlFor="offersVideo">Video visits (join from the patient&apos;s account)</Label>
                <Switch id="offersVideo" checked={form.watch('offersVideo')} onCheckedChange={(v) => form.setValue('offersVideo', v, { shouldDirty: true })} />
              </div>
              {form.formState.errors.offersVideo && <p className="text-xs text-destructive">{form.formState.errors.offersVideo.message}</p>}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="hours" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Weekly hours</CardTitle>
              <CardDescription>
                Turn a day on and set its working hours. Times are in {me?.timezone ? timezoneLabel(me.timezone) : 'the hospital timezone'}.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {hasExtraWindows && (
                <Alert>
                  <AlertDescription>
                    Some days had more than one window. Saving replaces them with one window per day.
                  </AlertDescription>
                </Alert>
              )}
              {DAYS.map((name, index) => (
                <div key={name} className="flex flex-wrap items-center gap-3">
                  <div className="flex w-28 items-center gap-2">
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
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="exceptions" className="mt-4">
          <DateOverrides doctorId={doctorId} overrides={data.dateOverrides} />
        </TabsContent>
      </Tabs>

      <div className="flex justify-end">
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving...' : 'Save changes'}
        </Button>
      </div>
    </form>
  );
}
