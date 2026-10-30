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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getErrorMessage } from '@/lib/errors';
import { PhotoUploader } from '@/features/staff/components/photo-uploader';
import { useDoctorQuery, useMeQuery, useProfileQuery, useUpdateProfileMutation } from '@/services/api';

const nameSchema = z.object({ name: z.string().trim().min(2, 'Enter your name').max(120) });
const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password'),
  newPassword: z.string().min(8, 'At least 8 characters'),
});

// Details (name, and for doctors the public photo) and password, each on its own tab.
export function ProfilePage() {
  const { data: profile, isLoading } = useProfileQuery();
  // A doctor's public photo lives on their profile. Other roles have no doctor record, so the query is skipped.
  const { data: me } = useMeQuery();
  const { data: doctor } = useDoctorQuery(me?.doctorId ?? '', { skip: !me?.doctorId });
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

  const hasPhoto = Boolean(me?.doctorId && doctor);

  return (
    <div className="space-y-6">
      <PageHeader title="Profile" description="Your name, sign-in details and, for doctors, your public photo." />

      <Tabs defaultValue="details" className="max-w-2xl">
        <TabsList>
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="password">Password</TabsTrigger>
        </TabsList>

        <TabsContent value="details" className="mt-4">
          <Card>
            <form onSubmit={nameForm.handleSubmit(saveName)}>
              <CardHeader>
                <CardTitle>Your details</CardTitle>
                <CardDescription>{profile.email}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {hasPhoto && me?.doctorId && doctor && (
                  <PhotoUploader doctorId={me.doctorId} name={profile.name} photoUrl={doctor.photoUrl} />
                )}
                <div className="space-y-2">
                  <Label htmlFor="name">Name</Label>
                  <Input id="name" {...nameForm.register('name')} />
                  {nameForm.formState.errors.name && (
                    <p className="text-xs text-destructive">{nameForm.formState.errors.name.message}</p>
                  )}
                </div>
              </CardContent>
              <CardFooter className="justify-end">
                <Button type="submit" disabled={state.isLoading}>Save</Button>
              </CardFooter>
            </form>
          </Card>
        </TabsContent>

        <TabsContent value="password" className="mt-4">
          <Card>
            <form onSubmit={passwordForm.handleSubmit(savePassword)}>
              <CardHeader>
                <CardTitle>Change password</CardTitle>
                <CardDescription>Use at least 8 characters.</CardDescription>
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
        </TabsContent>

      </Tabs>
    </div>
  );
}
