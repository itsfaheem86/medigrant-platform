import { useState } from 'react';
import { ChatPanel } from './ChatPanel';

// Floating bubble in the bottom-right corner. Opens the chat panel above it.
export function Widget({ apiBase, paymentsBase, hospitalKey }: { apiBase: string; paymentsBase: string; hospitalKey: string }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="fixed bottom-4 right-4 z-[2147483000] flex flex-col items-end gap-3 font-sans">
      {open && (
        <div className="w-[min(24rem,calc(100vw-2rem))]">
          <ChatPanel apiBase={apiBase} paymentsBase={paymentsBase} hospitalKey={hospitalKey} variant="floating" />
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Close booking assistant' : 'Open booking assistant'}
        className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--chat-brand)] text-2xl text-[var(--chat-brand-ink)] shadow-lg"
      >
        {open ? '×' : '\u{1F4AC}'}
      </button>
    </div>
  );
}
