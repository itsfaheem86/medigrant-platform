'use client';

import { Suspense } from 'react';
import { ResetForm } from '@/features/account/components/reset-form';

export default function PatientResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetForm />
    </Suspense>
  );
}

