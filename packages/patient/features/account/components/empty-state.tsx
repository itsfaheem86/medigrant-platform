'use client';

import Link from 'next/link';

export function EmptyState({ text, actionHref, actionLabel }: { text: string; actionHref?: string; actionLabel?: string }) {
  return (
    <div className="rounded-xl border border-dashed py-8 text-center text-sm text-muted-foreground">
      <p>{text}</p>
      {actionHref && (
        <Link href={actionHref} className="mt-2 inline-block font-medium text-foreground underline-offset-4 hover:underline">
          {actionLabel}
        </Link>
      )}
    </div>
  );
}
