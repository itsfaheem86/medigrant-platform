import { FileText, Paperclip, Trash2, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { getErrorMessage } from '@/lib/errors';
import { timezoneLabel } from '@/lib/timezone';
import { BookingQuickActions } from '@/components/booking-quick-actions';
import { VideoCall } from '@/features/visits/components/video-call';
import {
  useBookingNoteQuery,
  useBookingsQuery,
  useConfirmNoteAttachmentMutation,
  useMeQuery,
  usePresignNoteAttachmentMutation,
  useRemoveNoteAttachmentMutation,
  useSaveBookingNoteMutation,
  useVideoSessionMutation,
} from '@/services/api';

const ATTACHMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

// One visit: the call for a video visit, and the doctor's note with photos and PDFs. The patient sees the note too.
export function VisitPage({ bookingId }: { bookingId: string }) {
  const { data: bookings = [], isLoading: bookingsLoading } = useBookingsQuery({});
  const booking = bookings.find((b) => b.id === bookingId);
  const { data: me } = useMeQuery();
  // File links expire after five minutes, so the note is fetched again before they run out.
  const { data: note, isLoading: noteLoading, error } = useBookingNoteQuery(bookingId, { pollingInterval: 4 * 60 * 1000 });
  const [saveNote, saveState] = useSaveBookingNoteMutation();
  const [videoSession] = useVideoSessionMutation();
  const [presign] = usePresignNoteAttachmentMutation();
  const [confirm] = useConfirmNoteAttachmentMutation();
  const [remove] = useRemoveNoteAttachmentMutation();
  const [text, setText] = useState('');
  const [uploading, setUploading] = useState(false);

  // Show the saved note once it arrives. After that the doctor's edits stay as typed until saved.
  useEffect(() => {
    if (note) setText(note.text);
    // Only when the saved note changes, not while the doctor is typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note?.text]);

  if (bookingsLoading || noteLoading) return <Skeleton className="h-96" />;
  if (!booking) return <p className="text-sm text-muted-foreground">This visit was not found, or it is not yours.</p>;
  if (error) return <p className="text-sm text-destructive">{getErrorMessage(error)}</p>;

  const isVideo = booking.visitType === 'video';
  // The doctor can open the room on any confirmed video visit. The patient joins afterwards, once accepted.
  const canCall = isVideo && booking.status === 'confirmed';
  const zone = me?.timezone ?? booking.timezone;
  const when = new Date(booking.startUtc);

  async function onSaveNote() {
    try {
      await saveNote({ id: bookingId, text }).unwrap();
      toast.success('Note saved');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  async function onAttach(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!ATTACHMENT_TYPES.includes(file.type)) {
      toast.error('Attach a PDF, JPEG, PNG or WebP file');
      return;
    }
    if (file.size > ATTACHMENT_MAX_BYTES) {
      toast.error('Attachments must be 10 MB or smaller');
      return;
    }
    setUploading(true);
    try {
      const target = await presign({ id: bookingId, contentType: file.type }).unwrap();
      const form = new FormData();
      Object.entries(target.fields).forEach(([key, value]) => form.append(key, value));
      form.append('file', file); // the file must be the last field
      const upload = await fetch(target.url, { method: 'POST', body: form });
      if (!upload.ok) throw new Error('The file could not be uploaded');
      await confirm({ id: bookingId, key: target.key, filename: file.name }).unwrap();
      toast.success('Attached');
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  async function onRemove(attachmentId: string) {
    try {
      await remove({ id: bookingId, attachmentId }).unwrap();
      toast.success('Removed');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-lg font-semibold">{booking.patientName}</p>
        <p className="text-sm text-muted-foreground">
          {when.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', timeZone: zone })} ·{' '}
          {when.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', timeZone: zone })} · {timezoneLabel(zone, when)}
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader>
            <CardTitle>Video call</CardTitle>
            <CardDescription>
              {isVideo ? 'Join once the patient has asked and you have accepted the call.' : 'This visit is in person.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {canCall ? (
              <VideoCall getSession={() => videoSession(bookingId).unwrap()} />
            ) : (
              <p className="py-10 text-center text-sm text-muted-foreground">
                {!isVideo && 'No video call for this visit.'}
                {isVideo && booking.status !== 'confirmed' && `This visit is ${booking.status}, so the call is no longer available.`}
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Visit note</CardTitle>
            <CardDescription>Write what was discussed and attach any photos or reports. The patient can see these.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <Textarea
              rows={8}
              maxLength={5000}
              placeholder="Diagnosis, advice, follow-up..."
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <div className="flex justify-end">
              <Button onClick={onSaveNote} disabled={saveState.isLoading || text === (note?.text ?? '')}>
                {saveState.isLoading ? 'Saving...' : 'Save note'}
              </Button>
            </div>

            <div className="space-y-3 border-t pt-5">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">Attachments</p>
                <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm font-medium hover:bg-accent">
                  <Upload className="size-4" />
                  {uploading ? 'Uploading...' : 'Attach file'}
                  <input
                    type="file"
                    accept={ATTACHMENT_TYPES.join(',')}
                    className="sr-only"
                    onChange={onAttach}
                    disabled={uploading}
                  />
                </label>
              </div>
              {note?.attachments.length === 0 && <p className="text-sm text-muted-foreground">No files attached.</p>}
              <ul className="space-y-2">
                {note?.attachments.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      {a.contentType === 'application/pdf' ? <FileText className="size-4 shrink-0" /> : <Paperclip className="size-4 shrink-0" />}
                      {a.url ? (
                        <a href={a.url} target="_blank" rel="noreferrer" className="truncate underline-offset-4 hover:underline">
                          {a.filename}
                        </a>
                      ) : (
                        <span className="truncate">{a.filename}</span>
                      )}
                    </span>
                    <Button variant="ghost" size="icon" aria-label={`Remove ${a.filename}`} onClick={() => onRemove(a.id)}>
                      <Trash2 className="size-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Finish the visit or cancel the booking. Kept at the bottom, large, so it is easy to find and hard to miss. */}
      <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-5">
        <BookingQuickActions booking={booking} size="lg" />
      </div>
    </div>
  );
}
