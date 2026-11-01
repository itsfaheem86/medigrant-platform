// Shapes returned by the Medigrant API. Kept by hand here; the generated shared types come later.
export type ChatRole = 'user' | 'assistant';

export type ChatMessage = { role: ChatRole; content: string };

export type Proposal = {
  doctorId: string;
  doctorName: string;
  hospitalName: string;
  startUtc: string;
  localStart: string;
  reason: string | null;
  visitType: 'in_person' | 'video';
};

export type MessageResponse = { reply: string; proposal: Proposal | null };

export type ConfirmDetails = {
  patientName: string;
  patientEmail: string;
  patientPhone?: string;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = Array.isArray(data.message) ? data.message.join(', ') : data.message;
    throw new ApiError(message || 'Something went wrong. Please try again.', res.status);
  }
  return data as T;
}

// Streams the reply: onDelta gets each piece of text as it arrives, and the promise resolves with the final reply.
export async function streamMessage(
  apiBase: string,
  messages: ChatMessage[],
  hospitalKey: string | undefined,
  onDelta: (text: string) => void,
): Promise<MessageResponse> {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const res = await fetch(`${apiBase}/chat/message/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    body: JSON.stringify({ messages, hospitalKey, timezone }),
  });
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.message || 'Something went wrong. Please try again.', res.status);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let final: MessageResponse | null = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let end = buffer.indexOf('\n\n');
    while (end >= 0) {
      const chunk = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const line = chunk.split('\n').find((l) => l.startsWith('data: '));
      if (line) {
        const event = JSON.parse(line.slice(6)) as
          | { type: 'delta'; text: string }
          | { type: 'done'; reply: string; proposal: Proposal | null }
          | { type: 'error'; message: string };
        if (event.type === 'delta') onDelta(event.text);
        else if (event.type === 'done') final = { reply: event.reply, proposal: event.proposal };
        else throw new ApiError(event.message, 500);
      }
      end = buffer.indexOf('\n\n');
    }
  }
  if (!final) throw new ApiError('The reply was cut off. Please try again.', 500);
  return final;
}


export function confirmBooking(
  apiBase: string,
  proposal: Proposal,
  details: ConfirmDetails,
  hospitalKey?: string,
) {
  return post<{ id: string; startUtc: string; endUtc: string; status: string; confirmationUrl: string }>(`${apiBase}/chat/confirm`, {
    doctorId: proposal.doctorId,
    startUtc: proposal.startUtc,
    reason: proposal.reason ?? undefined,
    visitType: proposal.visitType,
    hospitalKey,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...details,
  });
}
