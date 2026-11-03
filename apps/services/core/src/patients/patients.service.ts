import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { paymentSummary } from '../bookings/booking-payments.service';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { MailerService } from '../mail/mailer.service';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';

export const PATIENT_TOKEN_PURPOSE = 'patient';
export const PATIENT_COOKIE = 'patient_token';
export const PATIENT_TOKEN_TTL = '14d';

const RESET_TTL_MS = 60 * 60 * 1000;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

// Patient accounts. Every query runs in owner context, because patients are not tied to a hospital. Each
// query filters by the signed-in patient's id, so one patient never sees another's data.
@Injectable()
export class PatientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly mailer: MailerService,
  ) {}

  async register(input: { name: string; email: string; password: string; phone?: string }) {
    const email = input.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(input.password, 12);
    try {
      return await this.prisma.withTenant({ role: 'owner' }, (tx) =>
        tx.patient.create({
          data: { email, name: input.name.trim(), phone: input.phone?.trim() || null, passwordHash },
          select: { id: true, name: true, email: true, phone: true },
        }),
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('An account with this email already exists. Sign in instead.');
      }
      throw error;
    }
  }

  async login(email: string, password: string) {
    const patient = await this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.patient.findUnique({
        where: { email: email.trim().toLowerCase() },
        select: { id: true, name: true, email: true, phone: true, passwordHash: true },
      }),
    );
    const valid = patient ? await bcrypt.compare(password, patient.passwordHash) : false;
    if (!patient || !valid) throw new UnauthorizedException('Invalid email or password');
    const { passwordHash: _hash, ...safe } = patient;
    return safe;
  }

  // The token used in the cookie. Only patient tokens carry the purpose claim.
  signSession(patientId: string) {
    return this.jwt.signAsync({ purpose: PATIENT_TOKEN_PURPOSE, sub: patientId }, { expiresIn: PATIENT_TOKEN_TTL });
  }

  // For booking: the patient in the cookie, or null for a guest. Never throws, so guest bookings still work.
  async patientIdFromToken(token: string | undefined): Promise<string | null> {
    if (!token) return null;
    try {
      const claims = await this.jwt.verifyAsync<{ purpose?: string; sub: string }>(token);
      if (claims.purpose !== PATIENT_TOKEN_PURPOSE) return null;
      const exists = await this.prisma.withTenant({ role: 'owner' }, (tx) =>
        tx.patient.findUnique({ where: { id: claims.sub }, select: { id: true } }),
      );
      return exists?.id ?? null;
    } catch {
      return null;
    }
  }

  me(patientId: string) {
    return this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.patient.findUniqueOrThrow({ where: { id: patientId }, select: { id: true, name: true, email: true, phone: true } }),
    );
  }

  // Same answer whether or not the email has an account.
  async requestPasswordReset(email: string) {
    const patient = await this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.patient.findUnique({ where: { email: email.trim().toLowerCase() }, select: { id: true, email: true } }),
    );
    if (patient) {
      const token = randomBytes(32).toString('base64url');
      const base = process.env.PATIENT_PUBLIC_URL ?? 'http://localhost:4000';
      // The token and the email are saved together, so the email exists only if the reset was set up.
      await this.prisma.withTenant({ role: 'owner' }, async (tx) => {
        await tx.patient.update({
          where: { id: patient.id },
          data: { passwordResetTokenHash: hashToken(token), passwordResetExpiresAt: new Date(Date.now() + RESET_TTL_MS) },
        });
        await this.mailer.queuePasswordReset(tx, null, patient.email, `${base}/reset-password?token=${token}`);
      });
    }
    return { ok: true };
  }

  async resetPassword(token: string, password: string) {
    const patient = await this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.patient.findUnique({
        where: { passwordResetTokenHash: hashToken(token) },
        select: { id: true, passwordResetExpiresAt: true },
      }),
    );
    if (!patient || !patient.passwordResetExpiresAt || patient.passwordResetExpiresAt < new Date()) {
      throw new BadRequestException('This link is invalid or has expired. Request a new one.');
    }
    const passwordHash = await bcrypt.hash(password, 12);
    await this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.patient.update({
        where: { id: patient.id },
        data: { passwordHash, passwordResetTokenHash: null, passwordResetExpiresAt: null, passwordChangedAt: new Date() },
      }),
    );
    return { ok: true };
  }

  // Name and phone only. Blank phone clears it.
  updateProfile(patientId: string, input: { name?: string; phone?: string }) {
    return this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.patient.update({
        where: { id: patientId },
        data: {
          ...(input.name !== undefined ? { name: input.name.trim() } : {}),
          ...(input.phone !== undefined ? { phone: input.phone.trim() || null } : {}),
        },
        select: { id: true, name: true, email: true, phone: true },
      }),
    );
  }

  // Checks the current password, then sets the new one. passwordChangedAt ends sessions issued before now.
  async changePassword(patientId: string, currentPassword: string, newPassword: string) {
    const patient = await this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.patient.findUniqueOrThrow({ where: { id: patientId }, select: { passwordHash: true } }),
    );
    const valid = await bcrypt.compare(currentPassword, patient.passwordHash);
    if (!valid) throw new UnauthorizedException('Current password is incorrect');
    const passwordHash = await bcrypt.hash(newPassword, 12);
    await this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.patient.update({ where: { id: patientId }, data: { passwordHash, passwordChangedAt: new Date() } }),
    );
    return { ok: true };
  }

  // Upcoming and past bookings of the signed-in patient, newest first.
  async myBookings(patientId: string) {
    const rows = await this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.booking.findMany({
        where: { patientId },
        orderBy: { startUtc: 'desc' },
        select: {
          id: true,
          startUtc: true,
          endUtc: true,
          timezone: true,
          status: true,
          visitType: true,
          videoRoom: true,
          videoRequestedAt: true,
          videoAcceptedAt: true,
          doctor: { select: { displayName: true, slug: true } },
          hospital: { select: { name: true, address: true } },
        },
      }),
    );
    // The room is never sent before the doctor accepts. The patient gets a join link from the join action.
    return rows.map(({ videoRoom: _room, ...b }) => ({
      ...b,
      videoStatus: b.visitType !== 'video' ? null : b.videoAcceptedAt ? 'accepted' : b.videoRequestedAt ? 'requested' : 'none',
    }));
  }

  // The receipt for one of the signed-in patient's own bookings. Another patient's booking is simply not found.
  async receipt(patientId: string, bookingId: string) {
    const booking = await this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.booking.findFirst({
        where: { id: bookingId, patientId },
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
          priceCents: true,
          currency: true,
          paymentMethod: true,
          paymentStatus: true,
          paidAt: true,
          doctor: { select: { displayName: true } },
          hospital: { select: { name: true, address: true } },
        },
      }),
    );
    if (!booking) throw new NotFoundException('Booking not found');

    return {
      receiptNumber: `RCP-${booking.id.slice(-8).toUpperCase()}`,
      issuedAt: new Date().toISOString(),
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
      payment:
        booking.priceCents > 0
          ? {
              amountCents: booking.priceCents,
              currency: booking.currency,
              method: booking.paymentMethod,
              status: booking.paymentStatus,
              paidAt: booking.paidAt,
              summary: paymentSummary(booking),
            }
          : null,
    };
  }

  // Asks the doctor to let the patient into the video visit.
  async requestVideo(patientId: string, bookingId: string) {
    return this.prisma.withTenant({ role: 'owner' }, async (tx) => {
      const booking = await this.videoBooking(tx, patientId, bookingId);
      if (!booking.videoRequestedAt) {
        await tx.booking.update({ where: { id: bookingId }, data: { videoRequestedAt: new Date() } });
      }
      return { videoStatus: booking.videoAcceptedAt ? 'accepted' : 'requested' };
    });
  }

  private async videoBooking(tx: Prisma.TransactionClient, patientId: string, bookingId: string) {
    const booking = await tx.booking.findFirst({
      where: { id: bookingId, patientId, visitType: 'video', status: 'confirmed' },
      select: { id: true, endUtc: true, videoRoom: true, videoRequestedAt: true, videoAcceptedAt: true },
    });
    if (!booking) throw new NotFoundException('Video visit not found');
    // Joining is allowed until an hour after the visit ends.
    if (booking.endUtc.getTime() + 60 * 60 * 1000 < Date.now()) throw new BadRequestException('This visit has ended');
    return booking;
  }

  // A patient can cancel their own confirmed appointment, as long as it has not started.
  async cancelBooking(patientId: string, bookingId: string) {
    return this.prisma.withTenant({ role: 'owner' }, async (tx) => {
      const booking = await tx.booking.findFirst({ where: { id: bookingId, patientId, status: 'confirmed' } });
      if (!booking) throw new NotFoundException('Booking not found');
      if (booking.startUtc <= new Date()) throw new BadRequestException('This appointment has already started');
      await tx.booking.update({ where: { id: bookingId }, data: { status: 'cancelled' } });
      return { id: bookingId, status: 'cancelled' as const };
    });
  }
}
