import { Building2 } from 'lucide-react';
import { ChangeEvent, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { getErrorMessage } from '@/lib/errors';
import { useConfirmLogoMutation, usePresignLogoMutation, useRemoveLogoMutation } from '@/services/api';

// Logo upload goes straight from the browser to S3 with a presigned POST, the same way doctor photos do. The type and
// size checks here are for a quick error; the signed policy enforces them in S3.
const LOGO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const LOGO_MAX_BYTES = 2 * 1024 * 1024;

// The logo controls only, without a card, so the profile page can place them inside its own card.
export function LogoUploader({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  const [presign] = usePresignLogoMutation();
  const [confirm] = useConfirmLogoMutation();
  const [remove] = useRemoveLogoMutation();
  const [busy, setBusy] = useState(false);

  async function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) {
      toast.error('Use a JPEG, PNG or WebP image');
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      toast.error('Logos must be 2 MB or smaller');
      return;
    }

    setBusy(true);
    try {
      const target = await presign({ contentType: file.type }).unwrap();
      const form = new FormData();
      Object.entries(target.fields).forEach(([key, value]) => form.append(key, value));
      form.append('file', file); // the file must be the last field
      const upload = await fetch(target.url, { method: 'POST', body: form });
      if (!upload.ok) throw new Error('The logo could not be uploaded to storage');
      await confirm({ key: target.key }).unwrap();
      toast.success('Logo updated');
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function onRemove() {
    try {
      await remove().unwrap();
      toast.success('Logo removed');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-muted">
        {logoUrl ? (
          <img src={logoUrl} alt={`${name} logo`} className="size-full object-contain" />
        ) : (
          <Building2 className="size-8 text-muted-foreground" />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor="logo" className="inline-flex h-9 cursor-pointer items-center rounded-md border px-3 text-sm font-medium hover:bg-accent">
          {busy ? 'Uploading...' : logoUrl ? 'Replace logo' : 'Upload logo'}
        </Label>
        <input id="logo" type="file" accept={LOGO_TYPES.join(',')} className="sr-only" onChange={onPick} disabled={busy} />
        {logoUrl && (
          <Button type="button" variant="ghost" onClick={onRemove} disabled={busy}>
            Remove
          </Button>
        )}
      </div>
      <p className="w-full text-xs text-muted-foreground">JPEG, PNG or WebP, up to 2 MB.</p>
    </div>
  );
}
