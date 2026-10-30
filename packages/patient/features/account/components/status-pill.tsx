'use client';

import { AccountBooking } from '@/features/account/api';

export function StatusPill({ status }: { status: AccountBooking['status'] }) {
  const label = status === 'confirmed' ? 'Confirmed' : status === 'cancelled' ? 'Cancelled' : 'Completed';
  const tone = status === 'confirmed' ? 'bg-emerald-100 text-emerald-800' : 'bg-muted text-muted-foreground';
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${tone}`}>{label}</span>;
}
