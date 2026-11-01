'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { usePatientLogout, usePatientMe } from '@/features/account/hooks/use-patient';

// Header control: "Sign in" when nobody is signed in, otherwise the account link and "Sign out".
export function AccountMenu() {
  const me = usePatientMe();
  const logout = usePatientLogout();
  const router = useRouter();

  if (me.isLoading) return null;

  if (!me.data) {
    return (
      <Button asChild variant="ghost" size="sm">
        <Link href="/login">Sign in</Link>
      </Button>
    );
  }

  async function onSignOut() {
    await logout.mutateAsync();
    router.push('/');
  }

  return (
    <div className="flex items-center gap-1">
      <Button asChild variant="ghost" size="sm">
        <Link href="/account">My bookings</Link>
      </Button>
      <Button variant="ghost" size="sm" onClick={onSignOut} disabled={logout.isPending}>
        Sign out
      </Button>
    </div>
  );
}
