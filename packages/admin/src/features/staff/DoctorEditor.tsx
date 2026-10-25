import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button, Card, ErrorText, Input } from '../../components/ui';
import { DoctorDetail, useDoctorQuery, useSetWorkingHoursMutation, useUpdateDoctorMutation, WorkingWindow } from '../../services/api';

// Slot settings in the style of Cal.com: how long each appointment is, how often a slot starts, and the gaps around it.
const schema = z.object({
  displayName: z.string().trim().min(2, 'Enter a public name').max(120),
  slotIntervalMinutes: z.number().int().min(5).max(240),
  durationMinutes: z.number().int().min(5).max(480),
  bufferMinutes: z.number().int().min(0).max(120),
  minNoticeMinutes: z.number().int().min(0).max(10080),
});
type SettingsValues = z.infer<typeof schema>;

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

type DayRow = { enabled: boolean; start: string; end: string; extraWindows: number };

const toHHMM = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const toMinutes = (value: string) => {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
};

function rowsFrom(windows: WorkingWindow[]): DayRow[] {
  return DAYS.map((_, weekday) => {
    const day = windows.filter((w) => w.weekday === weekday);
    const first = day[0];
    return {
      enabled: day.length > 0,
      start: first ? toHHMM(first.startMinute) : '09:00',
      end: first ? toHHMM(first.endMinute) : '17:00',
      extraWindows: Math.max(0, day.length - 1),
    };
  });
}

export function DoctorEditor({ doctorId }: { doctorId: string }) {
  const { data, isLoading, error } = useDoctorQuery(doctorId);
  const [updateDoctor, updateState] = useUpdateDoctorMutation();
  const [setHours, hoursState] = useSetWorkingHoursMutation();
  const [rows, setRows] = useState<DayRow[]>(rowsFrom([]));
  const [saved, setSaved] = useState(false);

  const form = useForm<SettingsValues>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (!data) return;
    applyDoctor(data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  function applyDoctor(d: DoctorDetail) {
    form.reset({
      displayName: d.displayName,
      slotIntervalMinutes: d.slotIntervalMinutes,
      durationMinutes: d.durationMinutes,
      bufferMinutes: d.bufferMinutes,
      minNoticeMinutes: d.minNoticeMinutes,
    });
    setRows(rowsFrom(d.workingHours));
  }

  async function save(values: SettingsValues) {
    setSaved(false);
    const windows = rows.flatMap((row, weekday) =>
      row.enabled ? [{ weekday, startMinute: toMinutes(row.start), endMinute: toMinutes(row.end) }] : [],
    );
    try {
      await updateDoctor({ id: doctorId, ...values }).unwrap();
      await setHours({ doctorId, windows }).unwrap();
      setSaved(true);
    } catch {
      // The error state of each mutation is shown below.
    }
  }

  if (isLoading) return <p className="text-slate-500">Loading schedule...</p>;
  if (error || !data) return <ErrorText error={error ?? { data: { message: 'Could not load this doctor' } }} />;

  const hasExtra = rows.some((r) => r.extraWindows > 0);

  return (
    <Card title={`Schedule: ${data.displayName}`}>
      <form className="space-y-6" onSubmit={form.handleSubmit(save)}>
        <div className="grid gap-4 md:grid-cols-2">
          <Input label="Public name" error={form.formState.errors.displayName?.message} {...form.register('displayName')} />
          <Input label="Appointment length (minutes)" type="number" error={form.formState.errors.durationMinutes?.message} {...form.register('durationMinutes', { valueAsNumber: true })} />
          <Input label="Start a new slot every (minutes)" type="number" error={form.formState.errors.slotIntervalMinutes?.message} {...form.register('slotIntervalMinutes', { valueAsNumber: true })} />
          <Input label="Gap before and after each appointment (minutes)" type="number" error={form.formState.errors.bufferMinutes?.message} {...form.register('bufferMinutes', { valueAsNumber: true })} />
          <Input label="Minimum notice before booking (minutes)" type="number" error={form.formState.errors.minNoticeMinutes?.message} {...form.register('minNoticeMinutes', { valueAsNumber: true })} />
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-medium text-slate-700">Weekly hours</h3>
          {hasExtra && (
            <p className="text-xs text-amber-700">
              Some days have more than one window. Saving here replaces them with one window per day.
            </p>
          )}
          {DAYS.map((name, i) => (
            <div key={name} className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex w-36 items-center gap-2">
                <input
                  type="checkbox"
                  checked={rows[i].enabled}
                  onChange={(e) => setRows((r) => r.map((row, j) => (j === i ? { ...row, enabled: e.target.checked } : row)))}
                />
                {name}
              </label>
              <input
                type="time"
                disabled={!rows[i].enabled}
                value={rows[i].start}
                onChange={(e) => setRows((r) => r.map((row, j) => (j === i ? { ...row, start: e.target.value } : row)))}
                className="rounded-lg border border-slate-300 px-2 py-1 disabled:opacity-40"
              />
              <span>to</span>
              <input
                type="time"
                disabled={!rows[i].enabled}
                value={rows[i].end}
                onChange={(e) => setRows((r) => r.map((row, j) => (j === i ? { ...row, end: e.target.value } : row)))}
                className="rounded-lg border border-slate-300 px-2 py-1 disabled:opacity-40"
              />
            </div>
          ))}
        </div>

        <ErrorText error={updateState.error ?? hoursState.error} />
        {saved && <p className="text-sm text-emerald-800">Schedule saved.</p>}
        <Button type="submit" disabled={updateState.isLoading || hoursState.isLoading}>
          {updateState.isLoading || hoursState.isLoading ? 'Saving...' : 'Save schedule'}
        </Button>
      </form>
    </Card>
  );
}
