'use client';

import { useState } from 'react';
import { accountApi, AccountError } from '@/features/account/api';
import { AuthCard } from '@/features/account/components/auth-card';
import { FieldError } from '@/features/account/components/field-error';
import { TextLink } from '@/features/account/components/text-link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function PatientForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await accountApi.forgotPassword(email);
      setSent(true);
    } catch (err) {
      setError(err instanceof AccountError ? err.message : 'Could not send the link. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <AuthCard
        title="Check your email"
        subtitle="If an account exists for that address, a reset link is on its way. The link expires in one hour."
        footer={<TextLink href="/login">Back to sign in</TextLink>}
      >
        <p className="text-center text-sm text-muted-foreground">You can close this page once you have opened the email.</p>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Forgot your password?"
      subtitle="Enter your email and we will send you a reset link."
      footer={<TextLink href="/login">Back to sign in</TextLink>}
    >
      <form className="space-y-5" onSubmit={onSubmit}>
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <FieldError message={error ?? undefined} />
        <Button type="submit" className="h-11 w-full" disabled={busy}>
          {busy ? 'Sending...' : 'Send reset link'}
        </Button>
      </form>
    </AuthCard>
  );
}
