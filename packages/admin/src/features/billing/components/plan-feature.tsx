import { Check, X } from 'lucide-react';

// Included features get a green check. Features outside the plan get a muted cross, without strikethrough.
export function Feature({ included, children }: { included: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3">
      <span
        className={`flex size-5 shrink-0 items-center justify-center rounded-full ${
          included ? 'bg-emerald-100 text-emerald-700' : 'bg-muted text-muted-foreground'
        }`}
      >
        {included ? <Check className="size-3.5" /> : <X className="size-3" />}
      </span>
      <span className={included ? 'text-foreground' : 'text-muted-foreground'}>{children}</span>
    </li>
  );
}
