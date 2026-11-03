import { FormEvent, useEffect, useRef, useState } from 'react';
import { ApiError, ChatMessage, confirmBooking, ConfirmDetails, formatMoney, Proposal, startCardCheckout, streamMessage } from './api';

const GREETING = 'Hi. Tell me what is bothering you, or what kind of doctor you need, and I will help you find a time.';
const SUGGESTIONS = ['I have stomach pain', 'I need a heart check-up', 'Book a general consultation'];

// Brand colour comes from --chat-brand. The fallback keeps the patient site styled when the variable is not set.
const BRAND_BG = 'bg-[var(--chat-brand,#0f766e)]';
const BRAND_INK = 'text-[var(--chat-brand-ink,#ffffff)]';

// receiptUrl opens the confirmation page, where the guest can download the receipt.
type Display = ChatMessage | { role: 'booked'; content: string; receiptUrl?: string };

// What is kept between visits: the conversation as shown, the history sent to the API, and a pending proposal.
type Saved = { display: Display[]; history: ChatMessage[]; proposal: Proposal | null };

const freshState = (): Saved => ({ display: [{ role: 'assistant', content: GREETING }], history: [], proposal: null });

// One saved conversation per chat widget, so a hospital's embed and the patient site never share a chat.
const storageKey = (apiBase: string, hospitalKey?: string) => `medigrant-chat:${apiBase}:${hospitalKey ?? 'marketplace'}`;

// Storage can be blocked or full. The chat still works then, it just does not remember.
function loadState(key: string): Saved | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

function saveState(key: string, state: Saved) {
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // Not saved. The conversation stays on screen until the page is left.
  }
}

// The chat window. `floating` is the widget bubble's card; `inline` fills a container such as the patient sheet.
export function ChatPanel({
  apiBase,
  paymentsBase = `${apiBase}/payments`,
  hospitalKey,
  variant = 'inline',
}: {
  apiBase: string;
  // The payments service, for card checkout. In production it shares the API's host under /api/payments.
  paymentsBase?: string;
  hospitalKey?: string;
  variant?: 'floating' | 'inline';
}) {
  const storage = storageKey(apiBase, hospitalKey);
  const [display, setDisplay] = useState<Display[]>(() => freshState().display);
  // History sent to the API. The greeting is not part of it, because the model did not write it.
  const history = useRef<ChatMessage[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  // Keep the newest message in view: on every new message and every streamed piece of text.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [display]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Saved state is read after the first render, so the server and the browser render the same thing.
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    const saved = loadState(storage);
    if (saved) {
      setDisplay(saved.display);
      history.current = saved.history;
      setProposal(saved.proposal);
    }
    setRestored(true);
  }, [storage]);

  useEffect(() => {
    if (restored) saveState(storage, { display, history: history.current, proposal });
  }, [restored, storage, display, proposal]);

  // Starts a new conversation: clears what was shown, what the API remembers, and what was saved.
  function endSession() {
    history.current = [];
    setDisplay(freshState().display);
    setProposal(null);
    setError(null);
    setInput('');
    try {
      localStorage.removeItem(storage);
    } catch {
      // Nothing to clear if storage is blocked. The screen is already reset.
    }
  }

  async function send(text: string) {
    const content = text.trim();
    if (!content || busy) return;
    setError(null);
    setBusy(true);
    setInput('');
    history.current = [...history.current, { role: 'user', content }];
    setDisplay((d) => [...d, { role: 'user', content }, { role: 'assistant', content: '' }]);
    // The reply appears word by word in the last message, as the server streams it.
    let streamed = '';
    const setLast = (text: string) =>
      setDisplay((d) => {
        const copy = [...d];
        copy[copy.length - 1] = { role: 'assistant', content: text };
        return copy;
      });
    try {
      const result = await streamMessage(apiBase, history.current.slice(-20), hospitalKey, (text) => {
        streamed += text;
        setLast(streamed);
      });
      history.current = [...history.current, { role: 'assistant', content: result.reply }];
      setLast(result.reply);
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
    // Browsers block a tab opened after waiting on the network, so the payment tab opens now, on the click, and is
    // pointed at Stripe once the checkout exists. It is closed again if anything fails.
    const payTab = proposal.fee && details.paymentMethod === 'card' ? window.open('', '_blank') : null;
    if (payTab) payTab.opener = null;
    try {
      const booking = await confirmBooking(apiBase, proposal, details, hospitalKey);
      // A card booking holds the slot while the patient pays. Stripe's page opens in a new tab, so the chat stays here,
      // and Stripe sends the patient to the confirmation page when the payment is done.
      if (booking.paymentToken) {
        const fee = proposal.fee ? formatMoney(proposal.fee.amountCents, proposal.fee.currency) : '';
        try {
          const url = await startCardCheckout(paymentsBase, booking.paymentToken);
          if (payTab) payTab.location.href = url;
          else window.open(url, '_blank', 'noopener');
          setDisplay((d) => [
            ...d,
            {
              role: 'booked',
              content: `Your time with ${proposal.doctorName} at ${formatLocal(booking.startUtc)} is held for 30 minutes. Pay ${fee} on the Stripe page that just opened. We email the confirmation once the payment arrives.`,
              receiptUrl: booking.confirmationUrl,
            },
          ]);
        } catch {
          payTab?.close();
          setDisplay((d) => [
            ...d,
            {
              role: 'booked',
              content: `Your time with ${proposal.doctorName} is held for 30 minutes. The payment page did not open; use the link to pay ${fee}.`,
              receiptUrl: booking.confirmationUrl,
            },
          ]);
        }
        setProposal(null);
        return;
      }
      setDisplay((d) => [
        ...d,
        {
          role: 'booked',
          content: `Booked with ${proposal.doctorName} at ${formatLocal(booking.startUtc)}. A confirmation will be sent to ${details.patientEmail}.`,
          receiptUrl: booking.confirmationUrl,
        },
      ]);
      setProposal(null);
    } catch (err) {
      payTab?.close();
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

  // Suggestions are offered only before the patient has written anything.
  const showSuggestions = display.length === 1 && !busy;
  const shell =
    variant === 'floating'
      ? 'h-[min(34rem,70vh)] rounded-2xl shadow-2xl ring-1 ring-slate-200'
      : 'h-full';

  return (
    <div className={`flex min-h-0 flex-col overflow-hidden bg-white text-sm text-slate-900 ${shell}`}>
      <div className="flex items-center justify-end border-b border-slate-100 px-4 py-2">
        <button type="button" onClick={endSession} className="text-xs font-medium text-slate-500 underline-offset-4 hover:text-slate-900 hover:underline">
          End session
        </button>
      </div>
      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
        {display.filter((m) => !(m.role === 'assistant' && m.content === '')).map((m, i) =>
          m.role === 'booked' ? (
            <div key={i} className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-emerald-900 ring-1 ring-emerald-200">
              <span aria-hidden>✓</span>
              <div className="space-y-2">
                <p>{m.content}</p>
                {m.receiptUrl && (
                  <a
                    href={m.receiptUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                  >
                    Download receipt (PDF)
                  </a>
                )}
              </div>
            </div>
          ) : (
            <div key={i} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
              <p
                className={
                  m.role === 'user'
                    ? `max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md px-3.5 py-2 leading-relaxed ${BRAND_BG} ${BRAND_INK}`
                    : 'max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-bl-md bg-slate-100 px-3.5 py-2 leading-relaxed text-slate-800'
                }
              >
                {m.content}
              </p>
            </div>
          ),
        )}

        {showSuggestions && (
          <div className="flex flex-wrap gap-2 pt-1">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => send(s)}
                className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 hover:border-slate-400 hover:bg-slate-50"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {proposal && (
          <ConfirmCard proposal={proposal} busy={busy} onConfirm={confirm} onCancel={() => setProposal(null)} />
        )}

        {busy && (
          <div className="flex justify-start">
            <span className="inline-flex gap-1 rounded-2xl rounded-bl-md bg-slate-100 px-3.5 py-3" aria-label="Assistant is typing">
              <span className="size-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.3s]" />
              <span className="size-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.15s]" />
              <span className="size-1.5 animate-bounce rounded-full bg-slate-400" />
            </span>
          </div>
        )}
        {error && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-800 ring-1 ring-rose-200" role="alert">
            {error}
          </p>
        )}
      </div>

      <form onSubmit={onSubmit} className="flex items-center gap-2 border-t border-slate-200 bg-white p-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Describe what you need"
          maxLength={2000}
          className="min-w-0 flex-1 rounded-full border border-slate-300 bg-slate-50 px-4 py-2 outline-none transition focus:border-[var(--chat-brand,#0f766e)] focus:bg-white"
          aria-label="Message"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className={`rounded-full px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${BRAND_BG} ${BRAND_INK}`}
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
  const fee = proposal.fee ?? null;
  const [paymentMethod, setPaymentMethod] = useState<'card' | 'cash'>(fee?.cardAvailable ? 'card' : 'cash');
  const amount = fee ? formatMoney(fee.amountCents, fee.currency) : null;

  function submit(e: FormEvent) {
    e.preventDefault();
    onConfirm({
      patientName: name.trim(),
      patientEmail: email.trim(),
      patientPhone: phone.trim() || undefined,
      paymentMethod: fee ? paymentMethod : undefined,
    });
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Proposed appointment</p>
        <p className="mt-1 font-semibold text-slate-900">{proposal.doctorName}</p>
        <p className="text-slate-600">{proposal.hospitalName}</p>
        <p className="mt-1 text-slate-700">{formatLocal(proposal.startUtc)}</p>
        {amount && <p className="mt-1 font-medium text-slate-900">Fee: {amount}</p>}
      </div>
      {fee && (
        <div className="space-y-1 text-slate-700" role="radiogroup" aria-label="How to pay">
          {fee.cardAvailable && (
            <label className="flex items-center gap-2">
              <input type="radio" name="payment" checked={paymentMethod === 'card'} onChange={() => setPaymentMethod('card')} />
              Pay now by card
            </label>
          )}
          <label className="flex items-center gap-2">
            <input type="radio" name="payment" checked={paymentMethod === 'cash'} onChange={() => setPaymentMethod('cash')} />
            Pay at the hospital
          </label>
        </div>
      )}
      <div className="space-y-2">
        <input
          required
          minLength={2}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Full name"
          aria-label="Full name"
          className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[var(--chat-brand,#0f766e)]"
        />
        <input
          required
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email for confirmation"
          aria-label="Email"
          className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[var(--chat-brand,#0f766e)]"
        />
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Phone (optional)"
          aria-label="Phone"
          className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-[var(--chat-brand,#0f766e)]"
        />
      </div>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy}
          className={`flex-1 rounded-lg px-3 py-2 font-medium disabled:opacity-50 ${BRAND_BG} ${BRAND_INK}`}
        >
          {fee && paymentMethod === 'card' ? `Book and pay ${amount}` : 'Confirm booking'}
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-100">
          Not now
        </button>
      </div>
    </form>
  );
}

function formatLocal(iso: string) {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
