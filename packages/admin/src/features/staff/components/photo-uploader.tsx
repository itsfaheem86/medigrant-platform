import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { getErrorMessage } from '@/lib/errors';
import { ChangeEvent } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useConfirmPhotoMutation, usePresignPhotoMutation, useRemovePhotoMutation } from '@/services/api';

// Photo upload goes straight from the browser to S3 with a presigned POST. The API only issues the
// policy and confirms the object afterwards. The type and size checks here are for a quick error;
// the signed policy enforces them in S3.
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PHOTO_MAX_BYTES = 2 * 1024 * 1024;

export function PhotoUploader({ doctorId, name, photoUrl }: { doctorId: string; name: string; photoUrl: string | null }) {
  const [presign] = usePresignPhotoMutation();
  const [confirm] = useConfirmPhotoMutation();
  const [remove] = useRemovePhotoMutation();
  const [busy, setBusy] = useState(false);

  async function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) {
      toast.error('Use a JPEG, PNG or WebP image');
      return;
    }
    if (file.size > PHOTO_MAX_BYTES) {
      toast.error('Photos must be 2 MB or smaller');
      return;
    }

    setBusy(true);
    try {
      const target = await presign({ doctorId, contentType: file.type }).unwrap();
      const form = new FormData();
      Object.entries(target.fields).forEach(([key, value]) => form.append(key, value));
      form.append('file', file); // the file must be the last field
      const upload = await fetch(target.url, { method: 'POST', body: form });
      if (!upload.ok) throw new Error('The photo could not be uploaded to storage');
      await confirm({ doctorId, key: target.key }).unwrap();
      toast.success('Photo updated');
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function onRemove() {
    try {
      await remove(doctorId).unwrap();
      toast.success('Photo removed');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  const initials = name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Photo</CardTitle>
        <CardDescription>Shown to patients on your profile. JPEG, PNG or WebP, up to 2 MB.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-4">
        <Avatar className="size-20">
          {photoUrl && <AvatarImage src={photoUrl} alt={name} />}
          <AvatarFallback className="text-lg">{initials}</AvatarFallback>
        </Avatar>
        <div className="flex flex-wrap gap-2">
          <Label htmlFor="photo" className="inline-flex h-9 cursor-pointer items-center rounded-md border px-3 text-sm font-medium hover:bg-accent">
            {busy ? 'Uploading...' : photoUrl ? 'Replace photo' : 'Upload photo'}
          </Label>
          <input id="photo" type="file" accept={PHOTO_TYPES.join(',')} className="sr-only" onChange={onPick} disabled={busy} />
          {photoUrl && (
            <Button type="button" variant="ghost" onClick={onRemove} disabled={busy}>
              Remove
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
