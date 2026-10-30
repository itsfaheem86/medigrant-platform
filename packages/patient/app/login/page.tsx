'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AccountError } from '@/features/account/api';
import { usePatientLogin } from '@/features/account/hooks/use-patient';
import { AuthCard } from '@/features/account/components/auth-card';
import { FieldError } from '@/features/account/components/field-error';
import { TextLink } from '@/features/account/components/text-link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function PatientLoginPage() {
  const router = useRouter();
  const login = usePatientLogin();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await login.mutateAsync({ email, password });
      router.push('/account');
    } catch (err) {
      setError(err instanceof AccountError ? err.message : 'Could not sign in. Please try again.');
    }
  }

  return (
    <AuthCard
      title="Sign in"
      subtitle="See your appointments and manage them in one place."
      footer={
        <>
          New to Medigrant? <TextLink href="/register">Create an account</TextLink>
        </>
      }
    >
      <form className="space-y-5" onSubmit={onSubmit}>
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <div className="text-right">
            <TextLink href="/forgot-password">
              <span className="text-xs">Forgot password?</span>
            </TextLink>
          </div>
        </div>
        <FieldError message={error ?? undefined} />
        <Button type="submit" className="h-11 w-full" disabled={login.isPending}>
          {login.isPending ? 'Signing in...' : 'Sign in'}
        </Button>
      </form>
    </AuthCard>
  );
}
