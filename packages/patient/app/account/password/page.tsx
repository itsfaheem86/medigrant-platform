'use client';

import { PasswordForm } from '@/features/account/components/account-settings';
import { usePatientMe } from '@/features/account/hooks/use-patient';

// Password screen. Changing it signs out other devices.
export default function AccountPasswordPage() {
  const me = usePatientMe();
  if (!me.data) return null;
  return (
    <div className="max-w-xl">
      <PasswordForm />
    </div>
  );
}
