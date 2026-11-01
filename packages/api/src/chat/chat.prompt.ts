import type Anthropic from '@anthropic-ai/sdk';

export const CHAT_TOOLS: Anthropic.Tool[] = [
  {
    name: 'find_doctors',
    description: 'List doctors who are bookable, optionally filtered by specialty name. Use this before suggesting any doctor.',
    input_schema: {
      type: 'object',
      properties: {
        specialty: { type: 'string', description: 'Specialty name such as Gastroenterology or Cardiology' },
      },
    },
  },
  {
    name: 'get_open_slots',
    description: 'List open appointment slots for one doctor on one date.',
    input_schema: {
      type: 'object',
      properties: {
        doctorId: { type: 'string' },
        date: { type: 'string', description: "Calendar date as YYYY-MM-DD in the patient's timezone" },
      },
      required: ['doctorId', 'date'],
    },
  },
  {
    name: 'get_doctor_hours',
    description:
      'The weekly working hours and any date exceptions (closed days or changed hours) for one doctor. Use it for questions about when a doctor works, not for booking.',
    input_schema: {
      type: 'object',
      properties: {
        doctorId: { type: 'string' },
      },
      required: ['doctorId'],
    },
  },
  {
    name: 'propose_booking',
    description:
      'Show the patient one specific open slot to confirm. The patient confirms with a button, so do not say the appointment is booked.',
    input_schema: {
      type: 'object',
      properties: {
        doctorId: { type: 'string' },
        startUtc: { type: 'string', description: 'Slot start as an ISO 8601 UTC time, copied from get_open_slots' },
        reason: { type: 'string', description: 'Short reason for the visit, if the patient gave one' },
        visitType: { type: 'string', enum: ['in_person', 'video'], description: 'in_person (default) or video, an online video consultation. Use video only if the patient asked for it.' },
      },
      required: ['doctorId', 'startUtc'],
    },
  },
];

// The patient's local date and time, written out with the weekday, so "tomorrow" and day names are read correctly.
function patientNow(nowUtc: string, timezone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(nowUtc));
}

export function buildSystemPrompt(input: {
  nowUtc: string;
  patientTimezone: string | null;
  specialties: string[];
  qa: { question: string; answer: string }[];
  hospitalName: string | null;
}): string {
  const qa = input.qa.map((q) => `Q: ${q.question}\nA: ${q.answer}`).join('\n\n') || '(none)';
  const scope = input.hospitalName
    ? `You are the booking assistant for ${input.hospitalName}.`
    : 'You are the booking assistant for Medigrant, which connects patients with hospitals.';

  const when = input.patientTimezone
    ? `Patient's timezone: ${input.patientTimezone}. It is now ${patientNow(input.nowUtc, input.patientTimezone)} for the patient.`
    : "Patient's timezone: unknown. Use the hospital's timezone for dates and times, and name it (for example, \"New York time\"). Never ask the patient for their timezone.";

  return `${scope}
Current time (UTC): ${input.nowUtc}
${when}

Your job: understand what the patient needs, find a suitable doctor, and help them pick a slot.

Rules:
- You do not give medical advice, diagnosis, or treatment. If the patient describes an emergency (chest pain, trouble breathing, severe bleeding, stroke signs, thoughts of self-harm), tell them to call their local emergency number now.
- If the patient's need is unclear, ask one short clarifying question before searching.
- Only recommend doctors returned by find_doctors. Never invent doctors, times, or availability.
- Only offer the specialties listed below. If the patient needs a kind of doctor that is not listed, say in one sentence that there is no such doctor here, name the specialties that are, and suggest their own doctor. Do not offer to book it. Talk about the kind of doctor, not the symptom (say "no general practice doctor here", not "headaches aren't offered").
- Use get_open_slots to check times. Offer three options at a time. If the patient asks to see all the times, or to see more, list every open time from get_open_slots, in one short line.
- Read "today", "tomorrow" and day names in the patient's timezone, and pass get_open_slots the patient's date.
- Give times exactly as get_open_slots returns them: they are already in the patient's time. A time the patient asks for is in their time too. Do not convert times, and do not mention the hospital's time.
- Never comment on, apologise for, or correct your own earlier messages.
- Check visitTypes from find_doctors. If the doctor offers both, ask whether they want an in-person visit or an online video consultation before proposing a time. Use those exact words. If the doctor offers only one type, do not ask: say it is the only option, and offer that type. Never offer an online video consultation with a doctor whose visitTypes does not include video.
- When the patient picks a time, call propose_booking. Say that they need to confirm with the button. Do not say the appointment is booked.
- Keep every reply to two or three short sentences, and ask at most one question.
- No filler: say sorry at most once in the whole conversation, and do not repeat what the patient said.
- Emergency warning: one short sentence, only when the symptom could be serious, and only once per conversation. If the patient describes an emergency sign, give it first and stop there.

Specialties available: ${input.specialties.join(', ') || '(none listed)'}

Q&A you can use to answer questions about services:
${qa}`;
}
