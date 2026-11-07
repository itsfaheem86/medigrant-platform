import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../tenant/tenant';
import { Prisma } from '../generated/prisma/client';
import { BookingQueryDto } from './dto/booking.dto';
import { BookingDetailsDto, StaffBookingDto } from './dto/staff-booking.dto';
import { BookingPaymentsService, paymentSummary } from '../bookings/booking-payments.service';
import { BookingsService } from '../bookings/bookings.service';
import { SlotsService } from '../slots/slots.service';
import { StorageService } from '../storage/storage.service';

const BOOKING_SELECT = {
  id: true,
  startUtc: true,
  endUtc: true,
  timezone: true,
  status: true,
  source: true,
  patientName: true,
  patientEmail: true,
  patientPhone: true,
  reason: true,
  visitType: true,
  videoRoom: true,
  videoRequestedAt: true,
  videoAcceptedAt: true,
  priceCents: true,
  currency: true,
  paymentMethod: true,
  paymentStatus: true,
  paidAt: true,
  holdExpiresAt: true,
  doctor: { select: { id: true, displayName: true } },
} satisfies Prisma.BookingSelect;

@Injectable()
export class BookingsAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
    private readonly payments: BookingPaymentsService,
    private readonly slots: SlotsService,
    private readonly storage: StorageService,
  ) {}

  private ctx(user: AuthUser) {
    return { role: 'staff' as const, hospitalId: user.hospitalId! };
  }

  // A doctor sees only their own bookings. Admins and managers see the whole hospital.
  private async ownDoctorId(tx: Prisma.TransactionClient, user: AuthUser): Promise<string | null | undefined> {
    if (user.role !== 'doctor') return undefined;
    const doctor = await tx.doctor.findFirst({ where: { staffId: user.sub }, select: { id: true } });
    return doctor?.id ?? null;
  }

  list(user: AuthUser, query: BookingQueryDto) {
    const from = query.from ? new Date(`${query.from}T00:00:00Z`) : undefined;
    const to = query.to ? new Date(`${query.to}T23:59:59.999Z`) : undefined;

    return this.prisma.withTenant(this.ctx(user), async (tx) => {
      const doctorId = await this.ownDoctorId(tx, user);
      if (doctorId === null) return [];

      return tx.booking.findMany({
        where: {
          hospitalId: user.hospitalId!,
          ...(doctorId ? { doctorId } : {}),
          ...(query.status ? { status: query.status } : {}),
          ...(from || to ? { startUtc: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
        },
        orderBy: { startUtc: 'asc' },
        select: BOOKING_SELECT,
      });
    });
  }

  // The doctor accepts a patient's request to join a video visit. After that the patient can join at any time.
  acceptVideo(user: AuthUser, bookingId: string) {
    return this.prisma.withTenant(this.ctx(user), async (tx) => {
      const booking = await tx.booking.findFirst({
        where: { id: bookingId, hospitalId: user.hospitalId!, visitType: 'video', status: 'confirmed' },
        select: { id: true, doctorId: true, videoRequestedAt: true, videoAcceptedAt: true },
      });
      if (!booking) throw new NotFoundException('Video visit not found');
      if (!booking.videoRequestedAt) throw new ForbiddenException('The patient has not asked to join yet');
      if (user.role === 'doctor') {
        const ownDoctor = await this.ownDoctorId(tx, user);
        if (booking.doctorId !== ownDoctor) throw new ForbiddenException('Doctors can only accept their own visits');
      }
      return tx.booking.update({
        where: { id: bookingId },
        data: { videoAcceptedAt: booking.videoAcceptedAt ?? new Date() },
        select: BOOKING_SELECT,
      });
    });
  }

  updateStatus(user: AuthUser, bookingId: string, status: 'confirmed' | 'completed' | 'cancelled') {
    return this.prisma.withTenant(this.ctx(user), async (tx) => {
      const booking = await tx.booking.findFirst({
        where: { id: bookingId, hospitalId: user.hospitalId! },
        select: { id: true, doctorId: true, status: true },
      });
      if (!booking) throw new NotFoundException('Booking not found');

      if (user.role === 'doctor') {
        const ownDoctor = await this.ownDoctorId(tx, user);
        if (booking.doctorId !== ownDoctor) throw new ForbiddenException('Doctors can only change their own bookings');
      }
      // A card booking waiting for its payment is confirmed by the payment, not by hand. It can still be cancelled.
      if (booking.status === 'pending_payment' && status !== 'cancelled') {
        throw new BadRequestException('This booking is waiting for its card payment. It can only be cancelled.');
      }

      return tx.booking.update({
        where: { id: bookingId },
        data: { status, ...(booking.status === 'pending_payment' ? { paymentStatus: 'expired' as const } : {}) },
        select: BOOKING_SELECT,
      });
    });
  }

  // Active doctors of this hospital, for front desk to book with. A doctor sees only their own schedule.
  bookableDoctors(user: AuthUser) {
    return this.prisma.withTenant(this.ctx(user), async (tx) => {
      const ownId = await this.ownDoctorId(tx, user);
      if (ownId === null) return [];
      const doctors = await tx.doctor.findMany({
        where: { hospitalId: user.hospitalId!, active: true, ...(ownId ? { id: ownId } : {}) },
        orderBy: { displayName: 'asc' },
        select: { id: true, displayName: true, offersInPerson: true, offersVideo: true, durationMinutes: true, feeCents: true, hospital: { select: { currency: true } } },
      });
      // The fee is shown in this currency. Doctors and front desk cannot read the hospital's profile.
      return doctors.map(({ hospital, ...doctor }) => ({ ...doctor, currency: hospital.currency }));
    });
  }

  // Open slots for one of this hospital's doctors, computed the same way the patient site computes them.
  async doctorSlots(user: AuthUser, doctorId: string, from: string, to: string) {
    await this.assertOwnDoctor(user, doctorId);
    return this.slots.getOpenSlots(doctorId, from, to);
  }

  // Front desk and managers can book with any doctor of the hospital. A doctor can book only with their own schedule.
  private async assertOwnDoctor(user: AuthUser, doctorId: string) {
    const doctor = await this.prisma.withTenant(this.ctx(user), (tx) =>
      tx.doctor.findFirst({ where: { id: doctorId, hospitalId: user.hospitalId! }, select: { id: true } }),
    );
    if (!doctor) throw new NotFoundException('Doctor not found');
    if (user.role === 'doctor') {
      const ownId = await this.prisma.withTenant(this.ctx(user), (tx) => this.ownDoctorId(tx, user));
      if (ownId !== doctorId) throw new ForbiddenException('Doctors can only book with their own schedule');
    }
  }

  // A doctor can change only their own bookings. Other roles are checked by the controller's role list.
  private async assertOwnBooking(user: AuthUser, bookingId: string) {
    if (user.role !== 'doctor') return;
    const booking = await this.prisma.withTenant(this.ctx(user), async (tx) => {
      const ownId = await this.ownDoctorId(tx, user);
      const found = await tx.booking.findFirst({ where: { id: bookingId, hospitalId: user.hospitalId! }, select: { doctorId: true } });
      return { ownId, found };
    });
    if (!booking.found) throw new NotFoundException('Booking not found');
    if (booking.found.doctorId !== booking.ownId) throw new ForbiddenException('Doctors can only change their own bookings');
  }

  // Front desk books a patient in. The same rules as the patient form apply: an open slot, an offered visit type, and
  // no double booking. The email is optional here.
  async createBooking(user: AuthUser, dto: StaffBookingDto) {
    await this.assertOwnDoctor(user, dto.doctorId);
    return this.bookings.createBooking({ ...dto, patientEmail: dto.patientEmail ?? null }, 'manual', null);
  }

  // Corrects the patient's details or reason. An empty value clears the field.
  async updateDetails(user: AuthUser, bookingId: string, dto: BookingDetailsDto) {
    await this.assertOwnBooking(user, bookingId);
    return this.prisma.withTenant(this.ctx(user), async (tx) => {
      const booking = await tx.booking.findFirst({ where: { id: bookingId, hospitalId: user.hospitalId! }, select: { id: true } });
      if (!booking) throw new NotFoundException('Booking not found');
      return tx.booking.update({
        where: { id: bookingId },
        data: {
          ...(dto.patientName !== undefined ? { patientName: dto.patientName } : {}),
          ...(dto.patientEmail !== undefined ? { patientEmail: dto.patientEmail || null } : {}),
          ...(dto.patientPhone !== undefined ? { patientPhone: dto.patientPhone || null } : {}),
          ...(dto.reason !== undefined ? { reason: dto.reason || null } : {}),
        },
        select: BOOKING_SELECT,
      });
    });
  }

  // Moves a confirmed booking to another open slot. The check lives in BookingsService.
  async move(user: AuthUser, bookingId: string, startUtc: string) {
    await this.assertOwnBooking(user, bookingId);
    return this.bookings.moveBooking(user.hospitalId!, bookingId, startUtc);
  }

  // The printable receipt for one booking. Doctors can print only their own bookings' receipts.
  async receipt(user: AuthUser, bookingId: string) {
    const row = await this.prisma.withTenant(this.ctx(user), async (tx) => {
      const doctorId = await this.ownDoctorId(tx, user);
      const booking = await tx.booking.findFirst({
        where: { id: bookingId, hospitalId: user.hospitalId! },
        select: {
          id: true,
          doctorId: true,
          startUtc: true,
          endUtc: true,
          timezone: true,
          status: true,
          visitType: true,
          patientName: true,
          patientEmail: true,
          patientPhone: true,
          reason: true,
          priceCents: true,
          currency: true,
          paymentMethod: true,
          paymentStatus: true,
          paidAt: true,
          doctor: { select: { displayName: true } },
          hospital: { select: { name: true, address: true, logoKey: true } },
        },
      });
      if (!booking) throw new NotFoundException('Booking not found');
      if (doctorId !== undefined && booking.doctorId !== doctorId) {
        throw new ForbiddenException('Doctors can only print receipts for their own bookings');
      }
      return booking;
    });

    return {
      // The last eight characters of the booking id. Short enough to read out, and unique per booking.
      receiptNumber: `RCP-${row.id.slice(-8).toUpperCase()}`,
      issuedAt: new Date().toISOString(),
      hospital: { name: row.hospital.name, address: row.hospital.address, logoUrl: this.storage.publicUrl(row.hospital.logoKey) },
      booking: {
        startUtc: row.startUtc,
        endUtc: row.endUtc,
        timezone: row.timezone,
        status: row.status,
        visitType: row.visitType,
        patientName: row.patientName,
        patientEmail: row.patientEmail,
        patientPhone: row.patientPhone,
        reason: row.reason,
        doctorName: row.doctor.displayName,
      },
      payment:
        row.priceCents > 0
          ? {
              amountCents: row.priceCents,
              currency: row.currency,
              method: row.paymentMethod,
              status: row.paymentStatus,
              paidAt: row.paidAt,
              summary: paymentSummary(row),
            }
          : null,
    };
  }

  // The token the payments service takes to record a cash payment or to open a card link, for a booking whose fee is
  // still to be paid. Front desk, managers and admins only; doctors do not take payments.
  async paymentToken(user: AuthUser, bookingId: string) {
    const booking = await this.prisma.withTenant(this.ctx(user), (tx) =>
      tx.booking.findFirst({
        where: { id: bookingId, hospitalId: user.hospitalId! },
        select: {
          id: true,
          hospitalId: true,
          status: true,
          priceCents: true,
          currency: true,
          paymentStatus: true,
          patientEmail: true,
          receiptToken: true,
          holdExpiresAt: true,
          doctor: { select: { displayName: true } },
          hospital: { select: { name: true } },
        },
      }),
    );
    if (!booking) throw new NotFoundException('Booking not found');
    if (booking.paymentStatus !== 'due' || booking.status === 'cancelled') {
      throw new BadRequestException('This booking has no payment due');
    }
    const paymentToken = await this.payments.paymentToken(
      { ...booking, doctorName: booking.doctor.displayName, hospitalName: booking.hospital.name },
      false,
    );
    return { paymentToken };
  }
}
