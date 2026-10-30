import { Check } from 'lucide-react';
import { STEPS } from '@/features/auth/registration-steps';

export function Progress({ step }: { step: number }) {
  return (
    <ol className="grid grid-cols-4 gap-2 border-b px-6 py-5 md:px-8">
      {STEPS.map((s, index) => {
        const done = index < step;
        const active = index === step;
        const Icon = s.icon;
        return (
          <li key={s.label} className="flex flex-col items-center gap-2 text-center">
            <span
              className={[
                'flex size-10 items-center justify-center rounded-full border-2 transition-colors',
                done && 'border-emerald-600 bg-emerald-600 text-white',
                active && 'border-emerald-600 bg-emerald-50 text-emerald-700 shadow-md shadow-emerald-600/20',
                !done && !active && 'border-muted bg-background text-muted-foreground',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              {done ? <Check className="size-5" /> : <Icon className="size-5" />}
            </span>
            <span className={`text-xs font-medium ${active ? 'text-foreground' : 'text-muted-foreground'}`}>{s.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
