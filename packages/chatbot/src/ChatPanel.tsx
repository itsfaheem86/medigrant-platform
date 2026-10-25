import { FormEvent, useRef, useState } from 'react';
import { ApiError, ChatMessage, confirmBooking, ConfirmDetails, Proposal, sendMessage } from './api';

const GREETING = 'Hi. Tell me what is bothering you, or what kind of doctor you need, and I will help you find a time.';

type Display = ChatMessage | { role: 'booked'; content: string };

// The chat window. Used inside the floating widget and inline in the patient app.
export function ChatPanel({ apiBase, hospitalKey }: { apiBase: string; hospitalKey?: string }) {
  const [display, setDisplay] = useState<Display[]>([{ role: 'assistant', content: GREETING }]);
  // History sent to the API. The greeting is not part of it, because the model did not write it.
  const history = useRef<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function send(text: string) {
    const content = text.trim();
    if (!content || busy) return;
    setError(null);
    setBusy(true);
    setInput('');
    history.current = [...history.current, { role: 'user', content }];
    setDisplay((d) => [...d, { role: 'user', content }]);
    try {
      const result = await sendMessage(apiBase, history.current.slice(-20), hospitalKey);
      history.current = [...history.current, { role: 'assistant', content: result.reply }];
      setDisplay((d) => [...d, { role: 'assistant', content: result.reply }]);
      if (result.proposal) setProposal(result.proposal);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  async function confirm(details: ConfirmDetails) {
    if (!proposal) return;
    setError(null);
    setBusy(true);
    try {
      const booking = await confirmBooking(apiBase, proposal, details, hospitalKey);
      setDisplay((d) => [
        ...d,
        {
          role: 'booked',
          content: `Booked with ${proposal.doctorName} at ${formatLocal(booking.startUtc)}. A confirmation will be sent to ${details.patientEmail}.`,
        },
      ]);
      setProposal(null);
    } catch (err) {
      // 409 means someone else took the slot. Keep the proposal visible so the patient can ask for another time.
      const message = err instanceof ApiError ? err.message : 'Booking failed. Please try again.';
      setError(message);
      if (err instanceof ApiError && err.status === 409) setProposal(null);
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    send(input);
  }

  return (
    <div className="flex h-full min-h-[24rem] flex-col rounded-2xl bg-white text-slate-900 shadow-xl ring-1 ring-slate-200">
      <div className="max-h-[22rem] flex-1 space-y-3 overflow-y-auto p-4 text-sm">
        {display.map((m, i) =>
          m.role === 'booked' ? (
            <div key={i} className="rounded-lg bg-emerald-50 p-3 text-emerald-900 ring-1 ring-emerald-200">
              {m.content}
            </div>
          ) : (
            <div key={i} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
              <p
                className={
                  m.role === 'user'
                    ? 'max-w-[85%] rounded-2xl rounded-br-sm bg-[var(--chat-brand)] px-3 py-2 text-[var(--chat-brand-ink)]'
                    : 'max-w-[85%] rounded-2xl rounded-bl-sm bg-slate-100 px-3 py-2'
                }
              >
                {m.content}
              </p>
            </div>
          ),
        )}

        {proposal && (
          <ConfirmCard proposal={proposal} busy={busy} onConfirm={confirm} onCancel={() => setProposal(null)} />
        )}

        {busy && <p className="text-slate-500">Thinking...</p>}
        {error && <p className="text-rose-700" role="alert">{error}</p>}
      </div>

      <form onSubmit={onSubmit} className="flex gap-2 border-t border-slate-200 p-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Describe what you need"
          maxLength={2000}
          className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[var(--chat-brand)]"
          aria-label="Message"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="rounded-lg bg-[var(--chat-brand)] px-4 py-2 text-sm font-medium text-[var(--chat-brand-ink)] disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </div>
  );
}

function ConfirmCard({
  proposal,
  busy,
  onConfirm,
  onCancel,
}: {
  proposal: Proposal;
  busy: boolean;
  onConfirm: (details: ConfirmDetails) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  function submit(e: FormEvent) {
    e.preventDefault();
    onConfirm({ patientName: name.trim(), patientEmail: email.trim(), patientPhone: phone.trim() || undefined });
  }

  return (
    <form onSubmit={submit} className="space-y-2 rounded-xl border border-slate-200 p-3">
      <p className="font-medium">
        {proposal.doctorName}, {proposal.hospitalName}
      </p>
      <p className="text-slate-600">{formatLocal(proposal.startUtc)}</p>
      <input
        required
        minLength={2}
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Your full name"
        className="w-full rounded-lg border border-slate-300 px-3 py-2"
      />
      <input
        required
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="Email for confirmation"
        className="w-full rounded-lg border border-slate-300 px-3 py-2"
      />
      <input
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        placeholder="Phone (optional)"
        className="w-full rounded-lg border border-slate-300 px-3 py-2"
      />
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy}
          className="flex-1 rounded-lg bg-[var(--chat-brand)] px-3 py-2 font-medium text-[var(--chat-brand-ink)] disabled:opacity-50"
        >
          Confirm booking
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg px-3 py-2 text-slate-600">
          Not now
        </button>
      </div>
    </form>
  );
}

function formatLocal(iso: string) {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
