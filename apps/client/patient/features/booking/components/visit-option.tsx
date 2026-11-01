import type { UseFormRegisterReturn } from 'react-hook-form';

// One choice in the visit-type picker: in person or video.
export function VisitOption({
  value,
  label,
  hint,
  register,
}: {
  value: 'in_person' | 'video';
  label: string;
  hint: string;
  register: UseFormRegisterReturn<'visitType'>;
}) {
  return (
    <label className="flex cursor-pointer flex-col gap-1 rounded-xl border p-3 transition has-[:checked]:border-primary has-[:checked]:bg-primary/5">
      <span className="flex items-center justify-between">
        <span className="font-medium">{label}</span>
        <input type="radio" value={value} className="size-4 accent-primary" {...register} />
      </span>
      <span className="text-xs text-muted-foreground">{hint}</span>
    </label>
  );
}
