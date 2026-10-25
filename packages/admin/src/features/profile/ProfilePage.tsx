import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button, Card, ErrorText, Input } from '../../components/ui';
import { useProfileQuery, useUpdateProfileMutation } from '../../services/api';

const nameSchema = z.object({ name: z.string().trim().min(2, 'Enter your name').max(120) });
const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password'),
  newPassword: z.string().min(10, 'At least 10 characters'),
});

export function ProfilePage() {
  const { data: profile, isLoading } = useProfileQuery();
  const [updateProfile, state] = useUpdateProfileMutation();
  const [saved, setSaved] = useState<string | null>(null);
  const nameForm = useForm<{ name: string }>({ resolver: zodResolver(nameSchema), values: profile ? { name: profile.name } : undefined });
  const passwordForm = useForm<{ currentPassword: string; newPassword: string }>({ resolver: zodResolver(passwordSchema) });

  if (isLoading || !profile) return <p className="text-slate-500">Loading...</p>;

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Card title="Your details">
        <form
          className="space-y-4"
          onSubmit={nameForm.handleSubmit(async (v) => {
            setSaved(null);
            await updateProfile({ name: v.name }).unwrap();
            setSaved('Name updated.');
          })}
        >
          <p className="text-sm text-slate-600">{profile.email}</p>
          <Input label="Name" error={nameForm.formState.errors.name?.message} {...nameForm.register('name')} />
          <Button type="submit" disabled={state.isLoading}>Save name</Button>
        </form>
      </Card>

      <Card title="Change password">
        <form
          className="space-y-4"
          onSubmit={passwordForm.handleSubmit(async (v) => {
            setSaved(null);
            await updateProfile(v).unwrap();
            passwordForm.reset();
            setSaved('Password changed.');
          })}
        >
          <Input label="Current password" type="password" error={passwordForm.formState.errors.currentPassword?.message} {...passwordForm.register('currentPassword')} />
          <Input label="New password" type="password" error={passwordForm.formState.errors.newPassword?.message} {...passwordForm.register('newPassword')} />
          <Button type="submit" disabled={state.isLoading}>Change password</Button>
        </form>
      </Card>

      <div className="md:col-span-2 space-y-2">
        <ErrorText error={state.error} />
        {saved && <p className="text-sm text-emerald-800">{saved}</p>}
      </div>
    </div>
  );
}
