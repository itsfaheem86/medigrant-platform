import { Video } from 'lucide-react';

// Link that opens a video visit. Styled as a colored button so it stands out from the text around it.
export function JoinCallButton({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex h-8 items-center gap-1.5 rounded-md bg-gradient-to-r from-teal-500 to-cyan-600 px-3 text-sm font-medium text-white shadow-sm shadow-teal-600/30 transition hover:from-teal-600 hover:to-cyan-700"
    >
      <Video className="size-4" />
      Join call
    </a>
  );
}
