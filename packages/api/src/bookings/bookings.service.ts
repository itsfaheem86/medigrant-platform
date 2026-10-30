import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { formatInZone } from '../slots/slot-math';
import { SlotsService } from '../slots/slots.service';
import { CreateBookingDto } from './dto/create-booking.dto';

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly slots: SlotsService,
  ) {}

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
        select: { hospitalId: true, offersInPerson: true, offersVideo: true, hospital: { select: { timezone: true } } },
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
      return await this.prisma.withTenant({ role: 'booking', hospitalId: doctor.hospitalId }, (tx) =>
        tx.booking.create({
          data: {
            hospitalId: doctor.hospitalId,
            doctorId: dto.doctorId,
            startUtc: new Date(slot.startUtc),
            endUtc: new Date(slot.endUtc),
            timezone: doctor.hospital.timezone,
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
          },
          select: { id: true, startUtc: true, endUtc: true, status: true },
        }),
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('That slot was just booked. Please choose another.');
      }
      throw error;
    }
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
