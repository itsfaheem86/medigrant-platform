import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../tenant/tenant';
import { Prisma } from '../generated/prisma/client';
import { BookingQueryDto } from './dto/booking.dto';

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
  doctor: { select: { id: true, displayName: true } },
} satisfies Prisma.BookingSelect;

@Injectable()
export class BookingsAdminService {
  constructor(private readonly prisma: PrismaService) {}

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
        select: { id: true, doctorId: true },
      });
      if (!booking) throw new NotFoundException('Booking not found');

      if (user.role === 'doctor') {
        const ownDoctor = await this.ownDoctorId(tx, user);
        if (booking.doctorId !== ownDoctor) throw new ForbiddenException('Doctors can only change their own bookings');
      }

      return tx.booking.update({ where: { id: bookingId }, data: { status }, select: BOOKING_SELECT });
    });
  }
}
