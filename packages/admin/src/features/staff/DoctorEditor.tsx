import { zodResolver } from '@hookform/resolvers/zod';
import { ReactNode, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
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

// The doctor's schedule as three numbered sections, in the order a clinic sets them up: who patients see, what they
// can book, and when the doctor is available. One form and one Save button cover all of them.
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

// One numbered part of the schedule. The hint says what the part controls, so the drawer reads top to bottom.
function Section({ step, title, hint, children }: { step: number; title: string; hint: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <div className="flex items-start gap-3">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-teal-600 text-xs font-semibold text-white">
          {step}
        </span>
        <div>
          <h3 className="font-semibold leading-6">{title}</h3>
          <p className="text-sm text-muted-foreground">{hint}</p>
        </div>
      </div>
      <div className="space-y-4 pl-9">{children}</div>
    </section>
  );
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
    <form className="flex flex-col gap-8" onSubmit={form.handleSubmit(save)}>
      <Section step={1} title="Public profile" hint="How patients find and recognize this doctor.">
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
      </Section>

      <Section step={2} title="Booking rules" hint="What patients can book, and how the slots are spaced.">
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
          <NumberField id="slotIntervalMinutes" label="New slot every (min)" form={form} />
          <NumberField id="bufferMinutes" label="Gap around each appointment (min)" form={form} />
          <NumberField id="minNoticeMinutes" label="Minimum notice (min)" form={form} />
        </div>
      </Section>

      <Section
        step={3}
        title="Availability"
        hint={<>When patients can book you. Times are in {me?.timezone ? timezoneLabel(me.timezone) : 'the hospital timezone'}.</>}
      >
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

        <DateOverrides doctorId={doctorId} overrides={data.dateOverrides} />
      </Section>

      <div className="sticky bottom-0 -mx-4 flex justify-end border-t bg-background/95 px-4 py-3 backdrop-blur">
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving...' : 'Save changes'}
        </Button>
      </div>
    </form>
  );
}
