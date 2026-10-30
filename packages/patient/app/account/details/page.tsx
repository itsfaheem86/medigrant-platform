'use client';

import { DetailsForm } from '@/features/account/components/account-settings';
import { usePatientMe } from '@/features/account/hooks/use-patient';

// Details screen: name and phone.
export default function AccountDetailsPage() {
  const me = usePatientMe();
  if (!me.data) return null;
  return (
    <div className="max-w-xl">
      <DetailsForm me={me.data} />
    </div>
  );
}
