// Email templates. The layout is the same as the API used to send, moved here so the notification service owns it.

// What one email says. The same content is sent as HTML and as plain text.
export type Layout = {
  subject: string;
  preheader: string;
  title: string;
  paragraphs: string[];
  details?: { label: string; value: string }[];
  button?: { label: string; url: string };
  footnote?: string;
};

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

// Email layout. Tables and inline styles, so it renders the same in the common mail clients.
export function renderHtml(layout: Layout): string {
  const details = layout.details
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0;border:1px solid #e2e8f0;border-radius:12px;border-collapse:separate;">
        ${layout.details
          .map(
            (d, i) => `<tr><td style="padding:14px 18px;${i > 0 ? 'border-top:1px solid #e2e8f0;' : ''}">
          <div style="font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:#64748b;">${escape(d.label)}</div>
          <div style="margin-top:4px;font-size:15px;color:#0f172a;">${escape(d.value)}</div>
        </td></tr>`,
          )
          .join('')}
      </table>`
    : '';
  const button = layout.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 4px;">
        <tr><td style="border-radius:999px;background:#0f766e;">
          <a href="${escape(layout.button.url)}" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">${escape(layout.button.label)}</a>
        </td></tr>
      </table>`
    : '';
  const paragraphs = layout.paragraphs
    .map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">${escape(p)}</p>`)
    .join('');
  const footnote = layout.footnote
    ? `<p style="margin:18px 0 0;font-size:13px;line-height:1.6;color:#64748b;">${escape(layout.footnote)}</p>`
    : '';

  return `<!doctype html>
<html>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;">
  <span style="display:none;max-height:0;overflow:hidden;">${escape(layout.preheader)}</span>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;">
        <tr><td style="background:linear-gradient(135deg,#0f766e,#0e7490);padding:26px 32px;">
          <div style="font-size:20px;font-weight:700;color:#ffffff;letter-spacing:-.01em;">Medigrant</div>
        </td></tr>
        <tr><td style="padding:32px;">
          <h1 style="margin:0 0 18px;font-size:22px;line-height:1.3;color:#0f172a;">${escape(layout.title)}</h1>
          ${paragraphs}
          ${details}
          ${button}
          ${footnote}
        </td></tr>
        <tr><td style="padding:20px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;">
          <p style="margin:0;font-size:12px;line-height:1.6;color:#94a3b8;">You are receiving this because of an appointment or account action on Medigrant. Please do not reply to this email.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// The plain-text copy, for mail clients that do not show HTML.
export function renderText(layout: Layout): string {
  const lines = [layout.title, '', ...layout.paragraphs, ''];
  for (const d of layout.details ?? []) lines.push(`${d.label}: ${d.value}`);
  if (layout.details) lines.push('');
  if (layout.button) lines.push(`${layout.button.label}: ${layout.button.url}`, '');
  if (layout.footnote) lines.push(layout.footnote, '');
  lines.push('Medigrant. Please do not reply to this email.');
  return lines.join('\n');
}


export type BookingData = {
  patientName: string;
  doctorName: string;
  hospitalName: string;
  when: string;
  receiptUrl: string;
  joinUrl?: string;
  // The fee and how it stands, already formatted, for example "$50.00, paid by card" or "$50.00, pay at the hospital".
  // Absent for a free booking.
  payment?: string;
};

export function passwordResetLayout(data: { link: string }): Layout {
  return {
    subject: "Reset your Medigrant password",
    preheader: "Choose a new password. The link works once and expires in one hour.",
    title: "Reset your password",
    paragraphs: ["We received a request to reset your password. Use the button below to choose a new one."],
    button: { label: "Choose a new password", url: data.link },
    footnote: "The link works once and expires in one hour. If you did not ask for this, you can ignore this email.",
  };
}

export function bookingConfirmationLayout(data: BookingData): Layout {
  return {
    subject: `Your appointment with ${data.doctorName} is confirmed`,
    preheader: `Confirmed for ${data.when}`,
    title: "Your appointment is confirmed",
    paragraphs: [`Hi ${data.patientName}, your visit is booked. Here are the details.`],
    details: [
      { label: "Doctor", value: data.doctorName },
      { label: "Hospital", value: data.hospitalName },
      { label: "When", value: data.when },
      ...(data.payment ? [{ label: "Payment", value: data.payment }] : []),
      ...(data.joinUrl ? [{ label: "Join the online visit", value: data.joinUrl }] : []),
    ],
    button: { label: "View your receipt", url: data.receiptUrl },
    footnote: "Keep this email. The button is your way back to your booking if you are not signed in.",
  };
}

export function bookingMovedLayout(data: BookingData & { previousWhen: string }): Layout {
  return {
    subject: `Your appointment with ${data.doctorName} has moved`,
    preheader: `New time: ${data.when}`,
    title: "Your appointment has moved",
    paragraphs: [`Hi ${data.patientName}, the hospital moved your visit to a new time. Here are the updated details.`],
    details: [
      { label: "Doctor", value: data.doctorName },
      { label: "Hospital", value: data.hospitalName },
      { label: "New time", value: data.when },
      { label: "Previous time", value: data.previousWhen },
      ...(data.payment ? [{ label: "Payment", value: data.payment }] : []),
      ...(data.joinUrl ? [{ label: "Join the online visit", value: data.joinUrl }] : []),
    ],
    button: { label: "View your receipt", url: data.receiptUrl },
    footnote: "This replaces the time in your earlier confirmation email. If the new time does not suit you, please contact the hospital.",
  };
}

export function webhookAlertLayout(alert: { eventId: string; eventType: string; status: "failed" | "review"; error: string; dashboardUrl: string }): Layout {
  const review = alert.status === "review";
  return {
    subject: review ? `Stripe event needs a decision: ${alert.eventType}` : `Stripe event failed: ${alert.eventType}`,
    preheader: alert.error.slice(0, 120),
    title: review ? "A Stripe event needs a decision" : "A Stripe event could not be applied",
    paragraphs: [
      review
        ? "A hospital already has a live subscription, and Stripe reported a second one. Nothing was changed. Decide whether to refund or cancel the new one in Stripe, then mark the event resolved."
        : "Stripe will retry this event on its own. If it keeps failing, fix the cause and retry it from the Webhook events page.",
    ],
    details: [
      { label: "Event", value: alert.eventType },
      { label: "Event ID", value: alert.eventId },
      { label: "Error", value: alert.error },
    ],
    button: { label: "Open webhook events", url: alert.dashboardUrl },
    footnote: "Sent once per event. Stripe retries do not send another email.",
  };
}
