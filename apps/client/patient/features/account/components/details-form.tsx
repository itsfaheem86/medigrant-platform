'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AccountError, PatientMe } from '../api';
import { useUpdatePatient } from '../hooks/use-patient';
import { Notice } from '@/features/account/components/notice';

// Name and phone. Shown on the Details screen.
export function DetailsForm({ me }: { me: PatientMe }) {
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
