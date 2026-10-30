'use client';

export function Notice({ tone, text }: { tone: 'ok' | 'error'; text: string }) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-md px-3 py-2 text-sm ${tone === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-destructive/10 text-destructive'}`}
    >
      {text}
    </p>
  );
}
