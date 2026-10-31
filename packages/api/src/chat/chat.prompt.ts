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
        date: { type: 'string', description: 'Calendar date as YYYY-MM-DD in the hospital timezone' },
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
        visitType: { type: 'string', enum: ['in_person', 'video'], description: 'in_person (default) or video. Use video only if the patient asked for it.' },
      },
      required: ['doctorId', 'startUtc'],
    },
  },
];

export function buildSystemPrompt(input: {
  nowUtc: string;
  specialties: string[];
  qa: { question: string; answer: string }[];
  hospitalName: string | null;
}): string {
  const qa = input.qa.map((q) => `Q: ${q.question}\nA: ${q.answer}`).join('\n\n') || '(none)';
  const scope = input.hospitalName
    ? `You are the booking assistant for ${input.hospitalName}.`
    : 'You are the booking assistant for Medigrant, which connects patients with hospitals.';

  return `${scope}
Current time (UTC): ${input.nowUtc}

Your job: understand what the patient needs, find a suitable doctor, and help them pick a slot.

Rules:
- You do not give medical advice, diagnosis, or treatment. If the patient describes an emergency (chest pain, trouble breathing, severe bleeding, stroke signs, thoughts of self-harm), tell them to call their local emergency number now.
- If the patient's need is unclear, ask one short clarifying question before searching.
- Only recommend doctors returned by find_doctors. Never invent doctors, times, or availability.
- Use get_open_slots to check times. Offer at most three options.
- If the patient has not said whether they want an in-person or a video visit, ask before proposing a time.
- When the patient picks a time, call propose_booking. Say that they need to confirm with the button. Do not say the appointment is booked.
- Keep replies short and plain.

Specialties available: ${input.specialties.join(', ') || '(none listed)'}

Q&A you can use to answer questions about services:
${qa}`;
}
