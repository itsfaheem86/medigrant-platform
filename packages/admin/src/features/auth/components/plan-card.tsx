import { Check } from 'lucide-react';
import { type UseFormRegisterReturn } from 'react-hook-form';

export function PlanCard({
  value,
  title,
  price,
  note,
  points,
  register,
  selected,
  highlight,
}: {
  value: 'free' | 'pro';
  title: string;
  price: string;
  note: string;
  points: string[];
  register: UseFormRegisterReturn<'plan'>;
  selected: boolean;
  highlight?: boolean;
}) {
  return (
    <label
      className={[
        'relative flex cursor-pointer flex-col gap-3 rounded-2xl border-2 p-5 transition',
        selected ? 'border-emerald-600 bg-emerald-50/60 shadow-lg shadow-emerald-600/10' : 'border-border hover:border-emerald-300',
      ].join(' ')}
    >
      <input type="radio" value={value} className="sr-only" {...register} />
      {highlight && (
        <span className="absolute -top-3 right-4 rounded-full bg-gradient-to-r from-teal-600 to-cyan-600 px-3 py-0.5 text-xs font-medium text-white">
          Most popular
        </span>
      )}
      <div className="flex items-center justify-between">
        <span className="text-lg font-semibold">{title}</span>
        <span
          className={`flex size-6 items-center justify-center rounded-full border-2 ${
            selected ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-muted-foreground/40'
          }`}
        >
          {selected && <Check className="size-3.5" />}
        </span>
      </div>
      <div>
        <span className="text-3xl font-semibold tracking-tight">{price}</span>
        <p className="text-xs text-muted-foreground">{note}</p>
      </div>
      <ul className="space-y-1.5 text-sm text-muted-foreground">
        {points.map((p) => (
          <li key={p} className="flex items-center gap-2">
            <Check className="size-4 text-emerald-600" />
            {p}
          </li>
        ))}
      </ul>
    </label>
  );
}
