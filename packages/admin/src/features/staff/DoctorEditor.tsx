import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { DateOverrides } from '@/features/staff/DateOverrides';
import { SLUG_RE, useSlugCheck, type SlugStatus } from '@/features/staff/hooks/use-slug-check';
import { getErrorMessage } from '@/lib/errors';
import { ChangeEvent } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DoctorDetail,
  useConfirmPhotoMutation,
  useDoctorQuery,
  usePresignPhotoMutation,
  useRemovePhotoMutation,
  useSetWorkingHoursMutation,
  useUpdateDoctorMutation,
  WorkingWindow,
} from '@/services/api';

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PHOTO_MAX_BYTES = 2 * 1024 * 1024;

// Cal.com-style settings: appointment length, how often a new slot starts, the gap around each
// appointment, and the minimum notice a patient needs.
const schema = z.object({
  displayName: z.string().trim().min(2, 'Enter a public name').max(120),
  slug: z
    .string()
    .trim()
    .min(3, 'At least 3 characters')
    .max(60)
    .regex(SLUG_RE, 'Use lowercase letters, numbers and single hyphens'),
  durationMinutes: z.number().int().min(5).max(480),
  slotIntervalMinutes: z.number().int().min(5).max(240),
  bufferMinutes: z.number().int().min(0).max(120),
  minNoticeMinutes: z.number().int().min(0).max(10080),
});
type SettingsValues = z.infer<typeof schema>;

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
  const [updateDoctor, updateState] = useUpdateDoctorMutation();
  const [setHours, hoursState] = useSetWorkingHoursMutation();
  const [rows, setRows] = useState<DayRow[]>(rowsFrom([]).rows);
  const [hasExtraWindows, setHasExtraWindows] = useState(false);

  const form = useForm<SettingsValues>({ resolver: zodResolver(schema) });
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
    <div className="space-y-6">
      <form className="space-y-6" onSubmit={form.handleSubmit(save)}>
        <PhotoUploader doctorId={doctorId} name={data.displayName} photoUrl={data.photoUrl} />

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

        <Card>
          <CardHeader>
            <CardTitle>Weekly hours</CardTitle>
            <CardDescription>Turn a day on and set its working hours.</CardDescription>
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

        <div className="flex justify-end">
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving...' : 'Save changes'}
          </Button>
        </div>
      </form>

      <DateOverrides doctorId={doctorId} overrides={data.dateOverrides} />
    </div>
  );
}

// Photo upload goes straight from the browser to S3 with a presigned POST. The API only issues the
// policy and confirms the object afterwards. The type and size checks here are for a quick error;
// the signed policy enforces them in S3.
function PhotoUploader({ doctorId, name, photoUrl }: { doctorId: string; name: string; photoUrl: string | null }) {
  const [presign] = usePresignPhotoMutation();
  const [confirm] = useConfirmPhotoMutation();
  const [remove] = useRemovePhotoMutation();
  const [busy, setBusy] = useState(false);

  async function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) {
      toast.error('Use a JPEG, PNG or WebP image');
      return;
    }
    if (file.size > PHOTO_MAX_BYTES) {
      toast.error('Photos must be 2 MB or smaller');
      return;
    }

    setBusy(true);
    try {
      const target = await presign({ doctorId, contentType: file.type }).unwrap();
      const form = new FormData();
      Object.entries(target.fields).forEach(([key, value]) => form.append(key, value));
      form.append('file', file); // the file must be the last field
      const upload = await fetch(target.url, { method: 'POST', body: form });
      if (!upload.ok) throw new Error('The photo could not be uploaded to storage');
      await confirm({ doctorId, key: target.key }).unwrap();
      toast.success('Photo updated');
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function onRemove() {
    try {
      await remove(doctorId).unwrap();
      toast.success('Photo removed');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  const initials = name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Photo</CardTitle>
        <CardDescription>Shown to patients on your profile. JPEG, PNG or WebP, up to 2 MB.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-4">
        <Avatar className="size-20">
          {photoUrl && <AvatarImage src={photoUrl} alt={name} />}
          <AvatarFallback className="text-lg">{initials}</AvatarFallback>
        </Avatar>
        <div className="flex flex-wrap gap-2">
          <Label htmlFor="photo" className="inline-flex h-9 cursor-pointer items-center rounded-md border px-3 text-sm font-medium hover:bg-accent">
            {busy ? 'Uploading...' : photoUrl ? 'Replace photo' : 'Upload photo'}
          </Label>
          <input id="photo" type="file" accept={PHOTO_TYPES.join(',')} className="sr-only" onChange={onPick} disabled={busy} />
          {photoUrl && (
            <Button type="button" variant="ghost" onClick={onRemove} disabled={busy}>
              Remove
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

// What the patient link check says, shown under the field.
function SlugHint({ status }: { status: SlugStatus }) {
  const text: Record<SlugStatus, { label: string; className: string } | null> = {
    unchanged: null,
    invalid: { label: 'Use lowercase letters, numbers and single hyphens', className: 'text-muted-foreground' },
    checking: { label: 'Checking...', className: 'text-muted-foreground' },
    available: { label: 'Available', className: 'text-emerald-700' },
    taken: { label: 'Already in use. Choose another link.', className: 'text-destructive' },
  };
  const hint = text[status];
  if (!hint) return null;
  return <p className={`text-xs ${hint.className}`}>{hint.label}</p>;
}

function NumberField({
  id,
  label,
  form,
}: {
  id: 'durationMinutes' | 'slotIntervalMinutes' | 'bufferMinutes' | 'minNoticeMinutes';
  label: string;
  form: ReturnType<typeof useForm<SettingsValues>>;
}) {
  const error = form.formState.errors[id];
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="number" min={0} {...form.register(id, { valueAsNumber: true })} />
      {error && <p className="text-xs text-destructive">{error.message}</p>}
    </div>
  );
}
