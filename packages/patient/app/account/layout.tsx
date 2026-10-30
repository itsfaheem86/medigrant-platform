'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { usePatientMe } from '@/features/account/hooks/use-patient';

const TABS = [
  { href: '/account', label: 'Appointments' },
  { href: '/account/details', label: 'Details' },
  { href: '/account/password', label: 'Password' },
];

// Shared frame for the account screens: greeting, tab bar, and the sign-in check.
export default function AccountLayout({ children }: { children: ReactNode }) {
  const me = usePatientMe();
  const pathname = usePathname();

  if (me.isLoading) return <p className="py-16 text-center text-sm text-muted-foreground">Loading your account...</p>;

  if (!me.data) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <h1 className="text-2xl font-semibold">Sign in to see your account</h1>
        <p className="mt-2 text-sm text-muted-foreground">Bookings made while signed in are saved here.</p>
        <div className="mt-6 flex justify-center gap-3">
          <Button asChild>
            <Link href="/login">Sign in</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/register">Create account</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 py-10">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Hello, {me.data.name.split(' ')[0]}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{me.data.email}</p>
      </div>

      <nav aria-label="Account" className="flex gap-1 border-b">
        {TABS.map((tab) => {
          const active = tab.href === '/account' ? pathname === '/account' : pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? 'page' : undefined}
              className={`-mb-px border-b-2 px-3 py-2 text-sm transition-colors ${
                active ? 'border-foreground font-medium text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>

      {children}
    </div>
  );
}
