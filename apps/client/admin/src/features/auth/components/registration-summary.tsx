import type { FormValues } from '@/features/auth/registration-steps';

// What will be created, shown before the admin chooses a plan. The password is not shown.
export function Summary({ values }: { values: Partial<FormValues> }) {
  const rows: [string, string | undefined][] = [
    ['Hospital', values.hospitalName],
    ['Profile link', values.slug ? `/hospitals/${values.slug}` : undefined],
    ['Timezone', values.timezone],
    ['Admin', values.adminName && values.adminEmail ? `${values.adminName} · ${values.adminEmail}` : undefined],
  ];
  return (
    <div className="rounded-2xl bg-muted/50 p-5">
      <p className="mb-3 text-sm font-semibold">Review</p>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="truncate font-medium">{value || '—'}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
