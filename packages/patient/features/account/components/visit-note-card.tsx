'use client';

import { useQuery } from '@tanstack/react-query';
import { FileText, Paperclip } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { accountApi } from '@/features/account/api';

// The doctor's note after the visit, and the photos or reports attached to it. Shown only when there is something.
export function VisitNoteCard({ bookingId, className }: { bookingId: string; className?: string }) {
  const { data: note, error } = useQuery({
    queryKey: ['patient', 'note', bookingId],
    queryFn: () => accountApi.visitNote(bookingId),
  });

  // Nothing to show for a visit the doctor has not written up yet.
  if (error || !note || (!note.text && note.attachments.length === 0)) return null;

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>Doctor&apos;s note</CardTitle>
        <CardDescription>What was discussed at your visit, and any files your doctor shared.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {note.text && <p className="whitespace-pre-line text-sm leading-6">{note.text}</p>}
        {note.attachments.length > 0 && (
          <ul className="space-y-2">
            {note.attachments.map((a) => (
              <li key={a.id} className="flex items-center gap-2 rounded-lg border p-3 text-sm">
                {a.contentType === 'application/pdf' ? <FileText className="size-4 shrink-0" /> : <Paperclip className="size-4 shrink-0" />}
                {a.url ? (
                  <a href={a.url} target="_blank" rel="noreferrer" className="truncate font-medium underline-offset-4 hover:underline">
                    {a.filename}
                  </a>
                ) : (
                  <span className="truncate">{a.filename}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
