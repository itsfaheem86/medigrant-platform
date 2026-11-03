import { ForbiddenException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { formatMoney } from '../bookings/booking-payments.service';
import { BookingsService } from '../bookings/bookings.service';
import { EmbeddingService, toVectorLiteral } from '../embeddings/embedding.service';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { formatInZone, isValidTimeZone, zonedToUtc } from '../slots/slot-math';
import { SlotsService } from '../slots/slots.service';
import { ChatConfirmDto, ChatMessageDto } from './dto/chat.dto';
import { buildSystemPrompt, CHAT_TOOLS } from './chat.prompt';
import { isOriginAllowed } from './origin';
import { runToolLoop } from './tool-loop';

type Scope = { mode: 'marketplace' } | { mode: 'embed'; hospitalId: string; hospitalName: string };

type Proposal = {
  doctorId: string;
  doctorName: string;
  hospitalName: string;
  startUtc: string;
  localStart: string;
  reason: string | null;
  visitType: 'in_person' | 'video';
  // The consultation fee, and whether this hospital takes cards online. null when the doctor charges nothing.
  fee: { amountCents: number; currency: string; cardAvailable: boolean } | null;
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Token counts across the model calls for one patient message. A message can take several calls when tools are used.
class ChatUsage {
  private calls = 0;
  private inputTokens = 0;
  private outputTokens = 0;
  private cacheReadTokens = 0;
  private cacheWriteTokens = 0;

  add(usage: Anthropic.Usage) {
    this.calls++;
    this.inputTokens += usage.input_tokens;
    this.outputTokens += usage.output_tokens;
    this.cacheReadTokens += usage.cache_read_input_tokens ?? 0;
    this.cacheWriteTokens += usage.cache_creation_input_tokens ?? 0;
  }

  totals() {
    return {
      calls: this.calls,
      inputTokens: this.inputTokens,
      outputTokens: this.outputTokens,
      cacheReadTokens: this.cacheReadTokens,
      cacheWriteTokens: this.cacheWriteTokens,
    };
  }
}

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);
  private readonly anthropic: Anthropic | null;
  private readonly model: string;
  private readonly patientSiteUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddings: EmbeddingService,
    private readonly slots: SlotsService,
    private readonly bookings: BookingsService,
    config: ConfigService,
  ) {
    const apiKey = config.get<string>('ANTHROPIC_API_KEY');
    this.anthropic = apiKey ? new Anthropic({ apiKey }) : null;
    this.model = config.get<string>('ANTHROPIC_MODEL', 'claude-haiku-5-5');
    // Where the patient site lives, for the confirmation link. Set PATIENT_SITE_URL in each environment.
    this.patientSiteUrl = (config.get<string>('PATIENT_SITE_URL') ?? 'http://localhost:4000').replace(/\/$/, '');
  }

  // No key means marketplace mode. A key means embed mode, and the origin must be on the hospital's list.
  async resolveScope(hospitalKey: string | undefined, origin: string | undefined): Promise<Scope> {
    if (!hospitalKey) return { mode: 'marketplace' };

    const [row] = await this.prisma.$queryRaw<{ id: string; name: string; allowedOrigins: string[] }[]>`
      SELECT * FROM hospital_embed_scope(${hospitalKey})
    `;
    if (!row) throw new ForbiddenException('This chat key is not valid for an active hospital');
    if (!isOriginAllowed(origin, row.allowedOrigins)) {
      throw new ForbiddenException('This site is not allowed to use the assistant');
    }
    return { mode: 'embed', hospitalId: row.id, hospitalName: row.name };
  }

  // onDelta, when given, receives each piece of the reply text as the model writes it (streaming).
  async handleMessage(dto: ChatMessageDto, origin: string | undefined, onDelta?: (text: string) => void) {
    if (!this.anthropic) throw new ServiceUnavailableException('The assistant is not configured yet');

    const scope = await this.resolveScope(dto.hospitalKey, origin);
    const latest = [...dto.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
    const context = await this.loadContext(scope, latest);
    const patientTz = dto.timezone && isValidTimeZone(dto.timezone) ? dto.timezone : null;
    const system = buildSystemPrompt({
      nowUtc: new Date().toISOString(),
      patientTimezone: patientTz,
      specialties: context.specialties,
      qa: context.qa,
      hospitalName: scope.mode === 'embed' ? scope.hospitalName : null,
    });

    let proposal: Proposal | null = null;
    const usage = new ChatUsage();
    const reply = await runToolLoop({
      messages: dto.messages.map((m) => ({ role: m.role, content: m.content })),
      create: async (messages) => {
        const params: Anthropic.MessageCreateParamsNonStreaming = {
          model: this.model,
          max_tokens: 700,
          system,
          tools: CHAT_TOOLS,
          messages,
        };
        let response: Anthropic.Message;
        if (!onDelta) {
          response = await this.anthropic!.messages.create(params);
        } else {
          // Text reaches the patient as it is written. The final message is still needed for tool calls.
          const stream = this.anthropic!.messages.stream(params);
          stream.on('text', (text) => onDelta(text));
          response = await stream.finalMessage();
        }
        usage.add(response.usage);
        return response;
      },
      runTool: async (name, input) => {
        const outcome = await this.runTool(name, input, scope, patientTz);
        if (outcome.proposal) proposal = outcome.proposal;
        return outcome.result;
      },
    });

    // One line per patient message, with every model call in it added up. This is what the chat costs: multiply the
    // token counts by the model's prices. No message text or patient data is logged.
    this.logger.log(
      JSON.stringify({
        event: 'chat_usage',
        model: this.model,
        mode: scope.mode,
        hospitalId: scope.mode === 'embed' ? scope.hospitalId : null,
        turns: dto.messages.length,
        proposed: proposal !== null,
        ...usage.totals(),
      }),
    );

    return {
      reply: reply || 'Sorry, I could not finish that. Could you try again, or use the booking form?',
      proposal,
    };
  }

  // The patient pressed Confirm. Only this endpoint creates a booking from chat.
  async confirm(dto: ChatConfirmDto, origin: string | undefined) {
    const scope = await this.resolveScope(dto.hospitalKey, origin);
    if (scope.mode === 'embed') {
      await this.assertDoctorInScope(dto.doctorId, scope);
    }
    const booking = await this.bookings.createBooking(
      {
        doctorId: dto.doctorId,
        startUtc: dto.startUtc,
        patientName: dto.patientName,
        patientEmail: dto.patientEmail,
        patientPhone: dto.patientPhone,
        reason: dto.reason,
        visitType: dto.visitType,
        timezone: dto.timezone,
        paymentMethod: dto.paymentMethod,
      },
      'chat',
    );
    // The confirmation page on the patient site has the receipt download. The token travels in the link.
    const confirmationUrl = `${this.patientSiteUrl}/booking/confirmed?ref=${encodeURIComponent(booking.id)}&t=${encodeURIComponent(booking.receiptToken)}`;
    // receiptToken lets the widget download the receipt PDF straight from the API, without leaving the hospital's site.
    return {
      id: booking.id,
      startUtc: booking.startUtc,
      endUtc: booking.endUtc,
      status: booking.status,
      confirmationUrl,
      // A card booking is held until it is paid. The widget opens the checkout with this token.
      paymentToken: booking.paymentToken,
      payment:
        booking.priceCents > 0
          ? { amountCents: booking.priceCents, currency: booking.currency, method: booking.paymentMethod, status: booking.paymentStatus }
          : null,
    };
  }

  // The Q&A the assistant may use. With embeddings on, only the entries closest to the patient's latest message.
  // Otherwise the hospital's entries as before, up to a fixed number.
  private async loadContext(scope: Scope, question: string) {
    const vector = this.embeddings.enabled && question.trim() ? await this.embeddings.embed(question) : null;
    return this.prisma.withTenant({ role: 'public' }, async (tx) => {
      const [specialties, qa] = await Promise.all([
        // Only specialties a bookable doctor offers, and in embed mode only this hospital's. Otherwise the assistant
        // offers a specialty the clinic does not have, and only finds out when the doctor search comes back empty.
        tx.specialty.findMany({
          where: {
            doctors: {
              some: { doctor: { active: true, ...(scope.mode === 'embed' ? { hospitalId: scope.hospitalId } : {}) } },
            },
          },
          select: { name: true },
          orderBy: { name: 'asc' },
        }),
        vector
          ? this.retrieveQa(tx, scope, vector)
          : tx.qaEntry.findMany({
              where: scope.mode === 'embed' ? { OR: [{ hospitalId: scope.hospitalId }, { hospitalId: null }] } : {},
              take: 40,
              select: { question: true, answer: true },
            }),
      ]);
      return { specialties: specialties.map((s) => s.name), qa };
    });
  }

  // The entries closest to the question, from this hospital and the platform-wide ones. Entries without an embedding
  // yet are added as well, so a new entry is never invisible to the assistant.
  private async retrieveQa(tx: Prisma.TransactionClient, scope: Scope, vector: number[]) {
    const literal = toVectorLiteral(vector);
    const hospitalId = scope.mode === 'embed' ? scope.hospitalId : null;
    const ranked = hospitalId
      ? await tx.$queryRaw<{ question: string; answer: string }[]>`
          SELECT question, answer FROM "QaEntry"
          WHERE "embedding" IS NOT NULL AND ("hospitalId" = ${hospitalId} OR "hospitalId" IS NULL)
          ORDER BY "embedding" <=> ${literal}::vector LIMIT 8`
      : await tx.$queryRaw<{ question: string; answer: string }[]>`
          SELECT question, answer FROM "QaEntry"
          WHERE "embedding" IS NOT NULL AND "hospitalId" IS NULL
          ORDER BY "embedding" <=> ${literal}::vector LIMIT 8`;
    const unembedded = hospitalId
      ? await tx.$queryRaw<{ question: string; answer: string }[]>`
          SELECT question, answer FROM "QaEntry"
          WHERE "embedding" IS NULL AND ("hospitalId" = ${hospitalId} OR "hospitalId" IS NULL) LIMIT 10`
      : await tx.$queryRaw<{ question: string; answer: string }[]>`
          SELECT question, answer FROM "QaEntry" WHERE "embedding" IS NULL AND "hospitalId" IS NULL LIMIT 10`;
    return [...ranked, ...unembedded];
  }

  // Returns the doctor's hospital timezone. Throws if the doctor is outside the widget's hospital.
  private async assertDoctorInScope(doctorId: string, scope: Scope) {
    const doctor = await this.prisma.withTenant({ role: 'public' }, (tx) =>
      tx.doctor.findUnique({
        where: { id: doctorId, active: true },
        select: {
          hospitalId: true,
          displayName: true,
          offersInPerson: true,
          offersVideo: true,
          feeCents: true,
          hospital: { select: { name: true, timezone: true, currency: true, cardPaymentsEnabled: true } },
        },
      }),
    );
    if (!doctor) return null;
    if (scope.mode === 'embed' && doctor.hospitalId !== scope.hospitalId) {
      throw new ForbiddenException('That doctor is not part of this hospital');
    }
    return doctor;
  }

  // Tool errors go back to the model as results, so it can recover instead of failing the whole turn.
  private async runTool(
    name: string,
    rawInput: unknown,
    scope: Scope,
    patientTz: string | null = null,
  ): Promise<{ result: unknown; proposal?: Proposal }> {
    const input = (rawInput ?? {}) as Record<string, unknown>;

    if (name === 'find_doctors') {
      const specialty = typeof input.specialty === 'string' ? input.specialty.trim() : '';
      const doctors = await this.prisma.withTenant({ role: 'public' }, (tx) =>
        tx.doctor.findMany({
          where: {
            active: true,
            ...(scope.mode === 'embed' ? { hospitalId: scope.hospitalId } : {}),
            ...(specialty
              ? { specialties: { some: { specialty: { name: { contains: specialty, mode: 'insensitive' } } } } }
              : {}),
          },
          take: 10,
          select: {
            id: true,
            displayName: true,
            offersInPerson: true,
            offersVideo: true,
            feeCents: true,
            hospital: { select: { name: true, currency: true } },
            specialties: { select: { specialty: { select: { name: true } } } },
          },
        }),
      );
      return {
        result: doctors.map((d) => ({
          doctorId: d.id,
          name: d.displayName,
          hospital: d.hospital.name,
          specialties: d.specialties.map((s) => s.specialty.name),
          // Only offer these. A doctor who offers one type must not be offered the other.
          visitTypes: [...(d.offersInPerson ? ['in_person'] : []), ...(d.offersVideo ? ['video'] : [])],
          fee: d.feeCents > 0 ? formatMoney(d.feeCents, d.hospital.currency) : 'free',
        })),
      };
    }

    if (name === 'get_doctor_hours') {
      const doctorId = String(input.doctorId ?? '');
      const inScope = await this.assertDoctorInScope(doctorId, scope);
      if (!inScope) return { result: { error: 'Unknown doctorId. Call find_doctors first.' } };

      const doctor = await this.prisma.withTenant({ role: 'public' }, (tx) =>
        tx.doctor.findUnique({
          where: { id: doctorId },
          select: {
            displayName: true,
            workingHours: { select: { weekday: true, startMinute: true, endMinute: true }, orderBy: { weekday: 'asc' } },
            dateOverrides: {
              where: { date: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
              orderBy: { date: 'asc' },
              take: 20,
              select: { date: true, unavailable: true, startMinute: true, endMinute: true },
            },
          },
        }),
      );
      if (!doctor) return { result: { error: 'Unknown doctorId. Call find_doctors first.' } };

      const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
      const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      return {
        result: {
          doctor: doctor.displayName,
          timezone: inScope.hospital.timezone,
          weeklyHours: doctor.workingHours.map((w) => ({
            day: days[w.weekday],
            from: clock(w.startMinute),
            to: clock(w.endMinute),
          })),
          dateExceptions: doctor.dateOverrides.map((o) => ({
            date: o.date.toISOString().slice(0, 10),
            closed: o.unavailable,
            from: o.startMinute === null ? null : clock(o.startMinute),
            to: o.endMinute === null ? null : clock(o.endMinute),
          })),
        },
      };
    }

    if (name === 'get_open_slots') {
      const doctorId = String(input.doctorId ?? '');
      const date = String(input.date ?? '');
      if (!DATE_PATTERN.test(date)) return { result: { error: 'date must be YYYY-MM-DD' } };
      const doctor = await this.assertDoctorInScope(doctorId, scope);
      if (!doctor) return { result: { error: 'Unknown doctorId. Call find_doctors first.' } };

      // The date is the patient's local date. Their day can span two hospital days, so search both and keep the
      // slots that start within the patient's day. Without a patient timezone, the hospital's is used.
      const hospitalTz = doctor.hospital.timezone;
      const tz = patientTz ?? hospitalTz;
      const dayStart = zonedToUtc(date, 0, tz);
      const dayEnd = zonedToUtc(date, 24 * 60, tz);
      const from = formatInZone(dayStart, hospitalTz).slice(0, 10);
      const to = formatInZone(new Date(dayEnd.getTime() - 1), hospitalTz).slice(0, 10);
      const { slots } = await this.slots.getOpenSlots(doctorId, from, to);
      const onDay = slots.filter((s) => {
        const t = Date.parse(s.startUtc);
        return t >= dayStart.getTime() && t < dayEnd.getTime();
      });
      // Only the patient's time is given. With the hospital's time alongside, the model sometimes matched "9am"
      // to the hospital's 9am and proposed a slot that was 7:30 PM for the patient.
      return {
        result: {
          timezone: tz,
          slots: onDay.slice(0, 8).map((s) => ({ startUtc: s.startUtc, time: formatInZone(new Date(s.startUtc), tz) })),
        },
      };
    }

    if (name === 'propose_booking') {
      const doctorId = String(input.doctorId ?? '');
      const startUtc = String(input.startUtc ?? '');
      const start = new Date(startUtc);
      if (Number.isNaN(start.getTime())) return { result: { error: 'startUtc is not a valid time' } };

      const doctor = await this.assertDoctorInScope(doctorId, scope);
      if (!doctor) return { result: { error: 'Unknown doctorId. Call find_doctors first.' } };

      const date = formatInZone(start, doctor.hospital.timezone).slice(0, 10);
      const { slots } = await this.slots.getOpenSlots(doctorId, date, date);
      const slot = slots.find((s) => Date.parse(s.startUtc) === start.getTime());
      if (!slot) return { result: { error: 'That time is not open. Use get_open_slots to offer real options.' } };

      // In person unless the patient asked for video. The doctor must offer the type chosen.
      const visitType: 'in_person' | 'video' = input.visitType === 'video' ? 'video' : 'in_person';
      if (visitType === 'video' && !doctor.offersVideo) return { result: { error: 'This doctor does not offer online video consultations. Offer an in-person visit instead.' } };
      if (visitType === 'in_person' && !doctor.offersInPerson) return { result: { error: 'This doctor does not offer in-person visits. Offer an online video consultation instead.' } };

      const reason = typeof input.reason === 'string' && input.reason.trim() ? input.reason.trim().slice(0, 500) : null;
      const proposal: Proposal = {
        doctorId,
        doctorName: doctor.displayName,
        hospitalName: doctor.hospital.name,
        startUtc: slot.startUtc,
        localStart: slot.localStart,
        reason,
        visitType,
        fee:
          doctor.feeCents > 0
            ? { amountCents: doctor.feeCents, currency: doctor.hospital.currency, cardAvailable: doctor.hospital.cardPaymentsEnabled }
            : null,
      };
      const payNote =
        doctor.feeCents > 0
          ? ` The fee is ${formatMoney(doctor.feeCents, doctor.hospital.currency)}; the patient chooses ${doctor.hospital.cardPaymentsEnabled ? 'card now or ' : ''}payment at the hospital on the card.`
          : '';
      return { result: { ok: true, note: `Shown to the patient. They confirm with the button.${payNote}` }, proposal };
    }

    return { result: { error: `Unknown tool: ${name}` } };
  }
}
