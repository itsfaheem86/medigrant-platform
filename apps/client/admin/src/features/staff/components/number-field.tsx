import type { SettingsValues } from '@/features/staff/settings-schema';
import { useForm } from 'react-hook-form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function NumberField({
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
