import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { getErrorMessage } from '@/lib/errors';
import { useProfileQuery, useUpdateProfileMutation } from '@/services/api';

const nameSchema = z.object({ name: z.string().trim().min(2, 'Enter your name').max(120) });
const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password'),
  newPassword: z.string().min(10, 'At least 10 characters'),
});

export function ProfilePage() {
  const { data: profile, isLoading } = useProfileQuery();
  const [updateProfile, state] = useUpdateProfileMutation();
  const nameForm = useForm<{ name: string }>({ resolver: zodResolver(nameSchema), defaultValues: { name: '' } });
  const passwordForm = useForm<{ currentPassword: string; newPassword: string }>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { currentPassword: '', newPassword: '' },
  });

  useEffect(() => {
    if (profile) nameForm.reset({ name: profile.name });
  }, [profile, nameForm]);

  async function saveName(values: { name: string }) {
    try {
      await updateProfile({ name: values.name }).unwrap();
      toast.success('Name updated');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  async function savePassword(values: { currentPassword: string; newPassword: string }) {
    try {
      await updateProfile(values).unwrap();
      passwordForm.reset({ currentPassword: '', newPassword: '' });
      toast.success('Password changed');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  if (isLoading || !profile) {
    return <Skeleton className="h-64 max-w-3xl" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Profile" description="Your name and sign-in details." />

      <div className="grid max-w-4xl gap-6 lg:grid-cols-2">
        <Card>
          <form onSubmit={nameForm.handleSubmit(saveName)}>
            <CardHeader>
              <CardTitle>Your details</CardTitle>
              <CardDescription>{profile.email}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input id="name" {...nameForm.register('name')} />
              {nameForm.formState.errors.name && (
                <p className="text-xs text-destructive">{nameForm.formState.errors.name.message}</p>
              )}
            </CardContent>
            <CardFooter className="justify-end">
              <Button type="submit" disabled={state.isLoading}>Save name</Button>
            </CardFooter>
          </form>
        </Card>

        <Card>
          <form onSubmit={passwordForm.handleSubmit(savePassword)}>
            <CardHeader>
              <CardTitle>Change password</CardTitle>
              <CardDescription>Use at least 10 characters.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="currentPassword">Current password</Label>
                <Input id="currentPassword" type="password" {...passwordForm.register('currentPassword')} />
                {passwordForm.formState.errors.currentPassword && (
                  <p className="text-xs text-destructive">{passwordForm.formState.errors.currentPassword.message}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="newPassword">New password</Label>
                <Input id="newPassword" type="password" {...passwordForm.register('newPassword')} />
                {passwordForm.formState.errors.newPassword && (
                  <p className="text-xs text-destructive">{passwordForm.formState.errors.newPassword.message}</p>
                )}
              </div>
            </CardContent>
            <CardFooter className="justify-end">
              <Button type="submit" disabled={state.isLoading}>Change password</Button>
            </CardFooter>
          </form>
        </Card>
      </div>
    </div>
  );
}
