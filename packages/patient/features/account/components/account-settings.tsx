'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AccountError, PatientMe } from '../api';
import { useChangePatientPassword, useUpdatePatient } from '../hooks/use-patient';

// Name and phone, and the password. Changing the password signs out other devices, not this one.
export function AccountSettings({ me }: { me: PatientMe }) {
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <DetailsForm me={me} />
      <PasswordForm />
    </div>
  );
}

function DetailsForm({ me }: { me: PatientMe }) {
  const update = useUpdatePatient();
  const [name, setName] = useState(me.name);
  const [phone, setPhone] = useState(me.phone ?? '');
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    try {
      await update.mutateAsync({ name: name.trim(), phone: phone.trim() });
      setMessage({ tone: 'ok', text: 'Your details are saved.' });
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof AccountError ? err.message : 'Could not save. Please try again.' });
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your details</CardTitle>
        <CardDescription>Used to pre-fill your bookings. Your email is the address you sign in with.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={onSubmit}>
          <div className="space-y-2">
            <Label htmlFor="settings-name">Full name</Label>
            <Input id="settings-name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="settings-phone">Phone</Label>
            <Input id="settings-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Email</Label>
            <p className="text-sm text-muted-foreground">{me.email}</p>
          </div>
          {message && <Notice tone={message.tone} text={message.text} />}
          <Button type="submit" disabled={update.isPending}>
            {update.isPending ? 'Saving...' : 'Save details'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function PasswordForm() {
  const change = useChangePatientPassword();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    if (next.length < 8) return setMessage({ tone: 'error', text: 'Use at least 8 characters.' });
    if (next !== confirm) return setMessage({ tone: 'error', text: 'The new passwords do not match.' });
    try {
      await change.mutateAsync({ currentPassword: current, newPassword: next });
      setCurrent('');
      setNext('');
      setConfirm('');
      setMessage({ tone: 'ok', text: 'Password changed. You are still signed in here; other devices were signed out.' });
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof AccountError ? err.message : 'Could not change the password.' });
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Change password</CardTitle>
        <CardDescription>At least 8 characters.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={onSubmit}>
          <div className="space-y-2">
            <Label htmlFor="current-password">Current password</Label>
            <Input id="current-password" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-password">New password</Label>
            <Input id="new-password" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirm-password">Confirm new password</Label>
            <Input id="confirm-password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
          </div>
          {message && <Notice tone={message.tone} text={message.text} />}
          <Button type="submit" disabled={change.isPending}>
            {change.isPending ? 'Changing...' : 'Change password'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function Notice({ tone, text }: { tone: 'ok' | 'error'; text: string }) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-md px-3 py-2 text-sm ${tone === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-destructive/10 text-destructive'}`}
    >
      {text}
    </p>
  );
}
