'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AccountError } from '@/features/account/api';
import { usePatientRegister } from '@/features/account/hooks/use-patient';
import { AuthCard } from '@/features/account/components/auth-card';
import { FieldError } from '@/features/account/components/field-error';
import { TextLink } from '@/features/account/components/text-link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function PatientRegisterPage() {
  const router = useRouter();
  const register = usePatientRegister();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Use at least 8 characters for your password.');
      return;
    }
    try {
      await register.mutateAsync({ name, email, password, phone: phone || undefined });
      router.push('/account');
    } catch (err) {
      setError(err instanceof AccountError ? err.message : 'Could not create your account. Please try again.');
    }
  }

  return (
    <AuthCard
      title="Create your account"
      subtitle="Your bookings are saved to your account, so you can manage them later."
      footer={
        <>
          Already have an account? <TextLink href="/login">Sign in</TextLink>
        </>
      }
    >
      <form className="space-y-5" onSubmit={onSubmit}>
        <div className="space-y-2">
          <Label htmlFor="name">Full name</Label>
          <Input id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="phone">Phone (optional)</Label>
          <Input id="phone" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <p className="text-xs text-muted-foreground">At least 8 characters.</p>
        </div>
        <FieldError message={error ?? undefined} />
        <Button type="submit" className="h-11 w-full" disabled={register.isPending}>
          {register.isPending ? 'Creating account...' : 'Create account'}
        </Button>
      </form>
    </AuthCard>
  );
}
