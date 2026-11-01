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

export function sendMessage(apiBase: string, messages: ChatMessage[], hospitalKey?: string) {
  // The assistant reads "today" and "tomorrow" in the patient's own timezone, and gives times in it.
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return post<MessageResponse>(`${apiBase}/chat/message`, { messages, hospitalKey, timezone });
}

// The receipt PDF, served by the API as a download, with the patient's own time on it.
export function receiptPdfUrl(apiBase: string, bookingId: string, receiptToken: string): string {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return `${apiBase}/patient/bookings/${encodeURIComponent(bookingId)}/receipt.pdf?token=${encodeURIComponent(receiptToken)}&tz=${encodeURIComponent(tz)}`;
}

export function confirmBooking(
  apiBase: string,
  proposal: Proposal,
  details: ConfirmDetails,
  hospitalKey?: string,
) {
  return post<{ id: string; startUtc: string; endUtc: string; status: string; confirmationUrl: string; receiptToken: string }>(`${apiBase}/chat/confirm`, {
    doctorId: proposal.doctorId,
    startUtc: proposal.startUtc,
    reason: proposal.reason ?? undefined,
    visitType: proposal.visitType,
    hospitalKey,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...details,
  });
}
