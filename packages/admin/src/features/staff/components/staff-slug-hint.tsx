import { type SlugStatus } from '@/features/staff/hooks/use-slug-check';

// What the patient link check says, shown under the field.
export function SlugHint({ status }: { status: SlugStatus }) {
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
