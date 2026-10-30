// What the live check says about the profile link, shown above the field.
export type SlugStatus = 'hidden' | 'invalid' | 'checking' | 'available' | 'taken';

export function SlugHint({ status }: { status: SlugStatus }) {
  const hint: Record<SlugStatus, { label: string; className: string } | null> = {
    hidden: null,
    invalid: null,
    checking: { label: 'Checking...', className: 'text-muted-foreground' },
    available: { label: 'Available', className: 'text-emerald-700' },
    taken: { label: 'Already taken. Choose another profile link.', className: 'text-destructive' },
  };
  const current = hint[status];
  if (!current) return null;
  return <p className={`text-xs font-medium ${current.className}`}>{current.label}</p>;
}
