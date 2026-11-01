import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes, timingSafeEqual } from 'crypto';
import { VideoService } from '../video/video.service';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { formatInZone, isValidTimeZone } from '../slots/slot-math';
import { SlotsService } from '../slots/slots.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { MailerService } from '../mail/mailer.service';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class BookingsService {
  private readonly patientSiteUrl: string;
  private readonly apiPublicUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly slots: SlotsService,
    private readonly mailer: MailerService,
    private readonly video: VideoService,
    config: ConfigService,
  ) {
    this.patientSiteUrl = (config.get<string>('PATIENT_SITE_URL') ?? 'http://localhost:4000').replace(/\/$/, '');
    // Where this API is reached from outside, for links in emails. Set API_PUBLIC_URL in each environment.
    this.apiPublicUrl = (config.get<string>('API_PUBLIC_URL') ?? 'http://localhost:3001/api').replace(/\/$/, '');
  }

  // What the confirmation page may show: time, doctor and hospital. No patient details.
  async confirmation(bookingId: string) {
    const [row] = await this.prisma.$queryRaw<
      {
        id: string;
        status: string;
        startUtc: Date;
        endUtc: Date;
        doctorName: string;
        doctorSlug: string;
        hospitalName: string;
        hospitalAddress: string | null;
        hospitalTimezone: string;
      }[]
    >`SELECT * FROM booking_confirmation(${bookingId})`;
    if (!row) throw new NotFoundException('Booking not found');
    return row;
  }

  // source records how the booking was made: the patient form ('manual') or the chatbot ('chat').
  // Front desk bookings may have no email, so the email is optional here. The public form still requires it.
  async createBooking(
    dto: Omit<CreateBookingDto, 'patientEmail'> & { patientEmail?: string | null },
    source: 'manual' | 'chat' = 'manual',
    patientId: string | null = null,
  ) {
    const requested = new Date(dto.startUtc);

    // Public lookup of the doctor's hospital, to get the timezone and tenant for the insert.
    const doctor = await this.prisma.withTenant({ role: 'public' }, (tx) =>
      tx.doctor.findUnique({
        where: { id: dto.doctorId, active: true },
        select: {
          hospitalId: true,
          offersInPerson: true,
          offersVideo: true,
          displayName: true,
          hospital: { select: { timezone: true, name: true } },
        },
      }),
    );
    if (!doctor) throw new NotFoundException('Doctor not found');

    const visitType = dto.visitType ?? 'in_person';
    if (visitType === 'video' && !doctor.offersVideo) throw new BadRequestException('This doctor does not offer video visits');
    if (visitType === 'in_person' && !doctor.offersInPerson) throw new BadRequestException('This doctor does not offer in-person visits');

    // The requested start must be one of the open slots for that local day.
    // This covers the notice period, working hours, overrides and busy time.
    const localDate = formatInZone(requested, doctor.hospital.timezone).slice(0, 10);
    const { slots } = await this.slots.getOpenSlots(dto.doctorId, localDate, localDate);
    const slot = slots.find((s) => Date.parse(s.startUtc) === requested.getTime());
    if (!slot) throw new ConflictException('That slot is not available');

    // The unique index on active bookings is the real guard. Two requests can both pass
    // the check above, and only one insert succeeds.
    try {
      const booking = await this.prisma.withTenant({ role: 'booking', hospitalId: doctor.hospitalId }, async (tx) => {
        const created = await tx.booking.create({
          data: {
            hospitalId: doctor.hospitalId,
            doctorId: dto.doctorId,
            startUtc: new Date(slot.startUtc),
            endUtc: new Date(slot.endUtc),
            timezone: doctor.hospital.timezone,
            receiptToken: randomBytes(24).toString('hex'),
            status: 'confirmed',
            source,
            patientName: dto.patientName,
            patientEmail: dto.patientEmail,
            patientPhone: dto.patientPhone,
            reason: dto.reason,
            patientId,
            visitType,
            // An unguessable room name. The patient joins through the account, once the doctor accepts.
            videoRoom: visitType === 'video' ? `medigrant-${randomBytes(12).toString('hex')}` : null,
            // A guest has no account to join from, so the join link in the email is the way in. It opens without a
            // doctor's approval, within the join window. Account bookings still wait for the doctor.
            videoAcceptedAt: visitType === 'video' && !patientId ? new Date() : null,
          },
          // The token is returned only to whoever made the booking. It opens the receipt later.
          select: { id: true, startUtc: true, endUtc: true, status: true, receiptToken: true },
        });

        // Confirmation email, when the patient gave an address. It is written in this transaction, so it exists only if
        // the booking is saved. EmailRelay sends it after the commit.
        if (dto.patientEmail) {
          // The patient's own time first, since that's who reads this email. The clinic's time follows when it differs.
          const fmt = (zone: string) =>
            new Date(created.startUtc).toLocaleString('en-GB', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
              timeZone: zone,
            });
          const patientZone = dto.timezone && isValidTimeZone(dto.timezone) ? dto.timezone : doctor.hospital.timezone;
          const clinicZone = doctor.hospital.timezone;
          const when =
            patientZone === clinicZone
              ? `${fmt(patientZone)} (${patientZone})`
              : `${fmt(patientZone)} (${patientZone}). Clinic time: ${fmt(clinicZone)} (${clinicZone})`;
          await this.mailer.queueBookingConfirmation(tx, doctor.hospitalId, {
            to: dto.patientEmail,
            patientName: dto.patientName,
            doctorName: doctor.displayName,
            hospitalName: doctor.hospital.name,
            when,
            // The button downloads the PDF straight from the API, in the patient's timezone. No page to load first.
            receiptUrl: `${this.patientSiteUrl}/booking/confirmed?ref=${encodeURIComponent(created.id)}&t=${encodeURIComponent(created.receiptToken)}`,
            joinUrl: visitType === 'video' && !patientId ? `${this.patientSiteUrl}/booking/join?ref=${encodeURIComponent(created.id)}&t=${encodeURIComponent(created.receiptToken)}` : undefined,
          });
        }
        return created;
      });
      return booking;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('That slot was just booked. Please choose another.');
      }
      throw error;
    }
  }

  // The receipt for a guest booking. The token from the booking response must match. Without it, or with the wrong
  // one, the booking is reported as not found, so nothing can be guessed from an id.
  // The call for a guest's online visit, opened from the booking email. The receipt token proves the link is theirs.
  // The room opens 15 minutes before the appointment and closes when it ends.
  async guestVideoSession(bookingId: string, token: string) {
    const booking = await this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.booking.findUnique({
        where: { id: bookingId },
        select: { startUtc: true, endUtc: true, status: true, visitType: true, videoRoom: true, patientId: true, receiptToken: true },
      }),
    );
    const given = Buffer.from(token ?? '');
    const expected = Buffer.from(booking?.receiptToken ?? '');
    if (!booking || given.length !== expected.length || !timingSafeEqual(given, expected)) {
      throw new NotFoundException('Visit not found');
    }
    // A signed-in patient's booking joins from their account, where the doctor's approval applies.
    if (booking.patientId) throw new BadRequestException('Sign in to your account to join this visit');
    if (booking.visitType !== 'video' || booking.status !== 'confirmed' || !booking.videoRoom) {
      throw new BadRequestException('This is not an online visit that can be joined');
    }
    const now = Date.now();
    if (now < booking.startUtc.getTime() - 15 * 60 * 1000) {
      throw new BadRequestException('The video call opens 15 minutes before the appointment');
    }
    if (now > booking.endUtc.getTime()) throw new BadRequestException('This video call has ended');
    return this.video.session(booking.videoRoom);
  }

  async receipt(bookingId: string, token: string) {
    const booking = await this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.booking.findUnique({
        where: { id: bookingId },
        select: {
          id: true,
          startUtc: true,
          endUtc: true,
          timezone: true,
          status: true,
          visitType: true,
          patientName: true,
          patientEmail: true,
          patientPhone: true,
          reason: true,
          receiptToken: true,
          patientId: true,
          doctor: { select: { displayName: true } },
          hospital: { select: { name: true, address: true } },
        },
      }),
    );
    const given = Buffer.from(token ?? '');
    const expected = Buffer.from(booking?.receiptToken ?? '');
    if (!booking || given.length !== expected.length || !timingSafeEqual(given, expected)) {
      throw new NotFoundException('Receipt not found');
    }

    // A guest's online visit carries its join link. The token has just been checked, so the link is theirs.
    const joinUrl =
      booking.visitType === 'video' && !booking.patientId
        ? `${this.patientSiteUrl}/booking/join?ref=${encodeURIComponent(booking.id)}&t=${encodeURIComponent(booking.receiptToken)}`
        : undefined;

    return {
      receiptNumber: `RCP-${booking.id.slice(-8).toUpperCase()}`,
      issuedAt: new Date().toISOString(),
      joinUrl,
      hospital: { name: booking.hospital.name, address: booking.hospital.address },
      booking: {
        startUtc: booking.startUtc,
        endUtc: booking.endUtc,
        timezone: booking.timezone,
        status: booking.status,
        visitType: booking.visitType,
        patientName: booking.patientName,
        patientEmail: booking.patientEmail,
        patientPhone: booking.patientPhone,
        reason: booking.reason,
        doctorName: booking.doctor.displayName,
      },
    };
  }

  // Moves a confirmed booking to another open slot of the same doctor. The new time is checked the same way a new
  // booking is, and the booking takes the hospital's current timezone, since the agreed time is now a new one.
  async moveBooking(hospitalId: string, bookingId: string, startUtc: string) {
    const ctx = { role: 'staff' as const, hospitalId };
    const booking = await this.prisma.withTenant(ctx, (tx) =>
      tx.booking.findFirst({ where: { id: bookingId, hospitalId }, select: { id: true, doctorId: true, status: true } }),
    );
    if (!booking) throw new NotFoundException('Booking not found');
    if (booking.status !== 'confirmed') throw new BadRequestException('Only confirmed bookings can be moved');

    const hospital = await this.prisma.withTenant(ctx, (tx) => tx.hospital.findUniqueOrThrow({ where: { id: hospitalId }, select: { timezone: true } }));
    const requested = new Date(startUtc);
    const localDate = formatInZone(requested, hospital.timezone).slice(0, 10);
    const { slots } = await this.slots.getOpenSlots(booking.doctorId, localDate, localDate);
    const slot = slots.find((s) => Date.parse(s.startUtc) === requested.getTime());
    if (!slot) throw new ConflictException('That slot is not available');

    try {
      return await this.prisma.withTenant(ctx, (tx) =>
        tx.booking.update({
          where: { id: bookingId },
          data: { startUtc: new Date(slot.startUtc), endUtc: new Date(slot.endUtc), timezone: hospital.timezone },
          select: { id: true, startUtc: true, endUtc: true, timezone: true },
        }),
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('That slot was just booked. Please choose another.');
      }
      throw error;
    }
  }
}
