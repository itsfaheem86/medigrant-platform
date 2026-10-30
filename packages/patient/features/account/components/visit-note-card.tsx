'use client';

import { useQuery } from '@tanstack/react-query';
import { ExternalLink, FileText, ImageIcon, NotebookPen } from 'lucide-react';
import { accountApi } from '@/features/account/api';

// The doctor's note after the visit, and the photos or reports attached to it. On the visit page it shows an empty
// state until the doctor writes something; on the receipt it stays hidden when there is nothing to show.
export function VisitNoteCard({ bookingId, className, showEmpty = false }: { bookingId: string; className?: string; showEmpty?: boolean }) {
  const { data: note, error } = useQuery({
    queryKey: ['patient', 'note', bookingId],
    queryFn: () => accountApi.visitNote(bookingId),
    // File links expire after five minutes, so the note is fetched again before they run out.
    refetchInterval: 4 * 60 * 1000,
  });

  if (error) return null;
  const hasContent = !!note && (!!note.text || note.attachments.length > 0);
  if (!hasContent && !showEmpty) return null;

  return (
    <section className={`rounded-3xl border bg-white p-6 shadow-sm ${className ?? ''}`}>
      <div className="mb-5 flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
          <NotebookPen className="size-5" />
        </span>
        <div>
          <h2 className="font-semibold">Doctor&apos;s note</h2>
          <p className="text-sm text-muted-foreground">What was discussed, and any files shared with you.</p>
        </div>
      </div>

      {!hasContent && <p className="rounded-2xl bg-slate-50 p-5 text-center text-sm text-muted-foreground">Your doctor has not written a note yet.</p>}

      {note?.text && <p className="whitespace-pre-line rounded-2xl bg-slate-50 p-5 text-sm leading-6 text-slate-800">{note.text}</p>}

      {note && note.attachments.length > 0 && (
        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {note.attachments.map((a) => {
            const isPdf = a.contentType === 'application/pdf';
            const Icon = isPdf ? FileText : ImageIcon;
            const body = (
              <>
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{a.filename}</span>
                  <span className="text-xs text-muted-foreground">{isPdf ? 'PDF document' : 'Photo'}</span>
                </span>
                {a.url && <ExternalLink className="size-4 shrink-0 text-muted-foreground" />}
              </>
            );
            return (
              <li key={a.id}>
                {a.url ? (
                  <a
                    href={a.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-3 rounded-2xl border p-3 transition hover:border-teal-200 hover:bg-teal-50/40"
                  >
                    {body}
                  </a>
                ) : (
                  <div className="flex items-center gap-3 rounded-2xl border p-3 opacity-70">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
