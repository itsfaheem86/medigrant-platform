import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '../generated/prisma/client';
import { MailerService } from '../mail/mailer.service';
import { PrismaService } from '../prisma/prisma.service';
import { isValidTimeZone } from '../slots/slot-math';

// How long a card booking holds its slot while the patient pays. Stripe's checkout page stays open at least 30 minutes,
// so a payment can land after the hold is released; applyPaid puts the booking back, or marks it for refund.
export const HOLD_MINUTES = 30;
// Holds are released this long after they expire, so a payment completed on the last minute still finds its booking.
const EXPIRY_GRACE_MINUTES = 5;
const EXPIRY_CHECK_MS = 60_000;
// A card link the front desk sends for an existing booking. The booking is already confirmed, so nothing is held.
const LINK_TOKEN_TTL = '24h';
export const PAYMENT_TOKEN_PURPOSE = 'booking-payment';

// What the payments service needs to take a payment for one booking. Signed by this API with the shared JWT secret, so
// the amount and the hospital cannot be changed by whoever carries the token.
export type PaymentTokenClaims = {
  purpose: typeof PAYMENT_TOKEN_PURPOSE;
  bookingId: string;
  hospitalId: string;
  amountCents: number;
  currency: string;
  description: string;
  patientEmail: string | null;
  // Where Stripe sends the patient afterwards. Included here so they cannot be pointed elsewhere.
  successUrl: string;
  cancelUrl: string;
  // true while the slot is held for this payment. The payments service only opens a checkout with time left on it.
  hold: boolean;
};

type BookingForEmail = {
  id: string;
  hospitalId: string;
  startUtc: Date;
  timezone: string;
  patientTimezone: string | null;
  patientName: string;
  patientEmail: string | null;
  patientId: string | null;
  visitType: 'in_person' | 'video';
  receiptToken: string;
  priceCents: number;
  currency: string;
  paymentMethod: 'none' | 'card' | 'cash';
  paymentStatus: string;
  doctor: { displayName: string };
  hospital: { name: string };
};

export const BOOKING_EMAIL_SELECT = {
  id: true,
  hospitalId: true,
  startUtc: true,
  timezone: true,
  patientTimezone: true,
  patientName: true,
  patientEmail: true,
  patientId: true,
  visitType: true,
  receiptToken: true,
  priceCents: true,
  currency: true,
  paymentMethod: true,
  paymentStatus: true,
  doctor: { select: { displayName: true } },
  hospital: { select: { name: true } },
} as const;

export function formatMoney(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency.toUpperCase()}`;
  }
}

// The payment line for emails and receipts. Undefined for a free booking.
export function paymentSummary(b: { priceCents: number; currency: string; paymentMethod: string; paymentStatus: string }) {
  if (b.priceCents <= 0) return undefined;
  const amount = formatMoney(b.priceCents, b.currency);
  if (b.paymentStatus === 'paid') return `${amount}, paid ${b.paymentMethod === 'card' ? 'by card' : 'in cash'}`;
  if (b.paymentStatus === 'due') return `${amount}, pay at the hospital`;
  if (b.paymentStatus === 'pending') return `${amount}, waiting for card payment`;
  if (b.paymentStatus === 'refunded') return `${amount}, refunded`;
  return amount;
}

// Paid bookings: the token the payments service takes, the confirmation email once a card payment lands, the copies the
// payments service sends back (paid, refunded, card payments on or off), and the release of holds nobody paid for.
@Injectable()
export class BookingPaymentsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('BookingPayments');
  private readonly patientSiteUrl: string;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly mailer: MailerService,
    config: ConfigService,
  ) {
    this.patientSiteUrl = (config.get<string>('PATIENT_SITE_URL') ?? 'http://localhost:4000').replace(/\/$/, '');
  }

  onApplicationBootstrap() {
    this.timer = setInterval(() => void this.releaseExpiredHolds(), EXPIRY_CHECK_MS);
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  confirmationUrl(bookingId: string, receiptToken: string) {
    return `${this.patientSiteUrl}/booking/confirmed?ref=${encodeURIComponent(bookingId)}&t=${encodeURIComponent(receiptToken)}`;
  }

  // The token for one booking. hold: the patient is paying for a slot held for them now. Otherwise the front desk is
  // sending a card link for a booking that already stands.
  async paymentToken(
    booking: {
      id: string;
      hospitalId: string;
      priceCents: number;
      currency: string;
      patientEmail: string | null;
      receiptToken: string;
      holdExpiresAt: Date | null;
      doctorName: string;
      hospitalName: string;
    },
    hold: boolean,
  ): Promise<string> {
    const back = this.confirmationUrl(booking.id, booking.receiptToken);
    const claims: PaymentTokenClaims = {
      purpose: PAYMENT_TOKEN_PURPOSE,
      bookingId: booking.id,
      hospitalId: booking.hospitalId,
      amountCents: booking.priceCents,
      currency: booking.currency,
      description: `Consultation with ${booking.doctorName}, ${booking.hospitalName}`,
      patientEmail: booking.patientEmail,
      successUrl: `${back}&paid=1`,
      cancelUrl: `${back}&paid=0`,
      hold,
    };
    if (hold && booking.holdExpiresAt) {
      const seconds = Math.max(1, Math.floor((booking.holdExpiresAt.getTime() - Date.now()) / 1000));
      return this.jwt.signAsync(claims, { expiresIn: seconds });
    }
    return this.jwt.signAsync(claims, { expiresIn: LINK_TOKEN_TTL });
  }

  // Writes the confirmation email into the outbox, in the caller's transaction.
  async queueConfirmationEmail(tx: Prisma.TransactionClient, booking: BookingForEmail): Promise<void> {
    if (!booking.patientEmail) return;
    await this.mailer.queueBookingConfirmation(tx, booking.hospitalId, this.bookingEmail(booking, booking.patientEmail));
  }

  // Writes the "your appointment moved" email into the outbox, in the caller's transaction.
  async queueMovedEmail(tx: Prisma.TransactionClient, booking: BookingForEmail, previousStartUtc: Date): Promise<void> {
    if (!booking.patientEmail) return;
    await this.mailer.queueBookingMoved(tx, booking.hospitalId, {
      ...this.bookingEmail(booking, booking.patientEmail),
      previousWhen: this.emailWhen(previousStartUtc, booking),
    });
  }

  // The patient's own time first, since that's who reads this email. The clinic's time follows when it differs.
  private emailWhen(startUtc: Date, booking: BookingForEmail): string {
    const fmt = (zone: string) =>
      new Date(startUtc).toLocaleString('en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: zone,
      });
    const clinicZone = booking.timezone;
    const patientZone = booking.patientTimezone && isValidTimeZone(booking.patientTimezone) ? booking.patientTimezone : clinicZone;
    return patientZone === clinicZone
      ? `${fmt(patientZone)} (${patientZone})`
      : `${fmt(patientZone)} (${patientZone}). Clinic time: ${fmt(clinicZone)} (${clinicZone})`;
  }

  private bookingEmail(booking: BookingForEmail, to: string) {
    return {
      to,
      patientName: booking.patientName,
      doctorName: booking.doctor.displayName,
      hospitalName: booking.hospital.name,
      when: this.emailWhen(booking.startUtc, booking),
      // The button downloads the PDF straight from the API, in the patient's timezone. No page to load first.
      receiptUrl: this.confirmationUrl(booking.id, booking.receiptToken),
      joinUrl:
        booking.visitType === 'video' && !booking.patientId
          ? `${this.patientSiteUrl}/booking/join?ref=${encodeURIComponent(booking.id)}&t=${encodeURIComponent(booking.receiptToken)}`
          : undefined,
      payment: paymentSummary(booking),
    };
  }

  // The payments service took the money, by card or at the desk. Returns what happened. A card booking whose hold already
  // ran out is put back if its slot is still free; if someone else has the slot, the payment is marked to be refunded.
  // Throws when the booking is not here, so the message is delivered again.
  async applyPaid(message: { bookingId: string; hospitalId: string; method: 'card' | 'cash'; paidAt: string }) {
    return this.prisma.withTenant({ role: 'owner' }, async (tx) => {
      const booking = await tx.booking.findUnique({ where: { id: message.bookingId }, select: { status: true, paymentStatus: true, hospitalId: true } });
      if (!booking) throw new Error(`No booking ${message.bookingId} yet`);
      if (booking.hospitalId !== message.hospitalId) throw new Error(`Booking ${message.bookingId} is not at hospital ${message.hospitalId}`);
      if (booking.paymentStatus === 'paid' || booking.paymentStatus === 'refunded' || booking.paymentStatus === 'refund_due') return 'skipped';

      const wasWaiting = booking.status === 'pending_payment' || booking.status === 'cancelled';
      try {
        // A savepoint, so a clash with the active-slot index rolls back only this update.
        await tx.$executeRaw`SAVEPOINT reinstate`;
        await tx.booking.update({
          where: { id: message.bookingId },
          data: {
            status: booking.status === 'completed' ? 'completed' : 'confirmed',
            paymentStatus: 'paid',
            paymentMethod: message.method,
            paidAt: new Date(message.paidAt),
            holdExpiresAt: null,
          },
        });
        await tx.$executeRaw`RELEASE SAVEPOINT reinstate`;
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
        await tx.$executeRaw`ROLLBACK TO SAVEPOINT reinstate`;
        // The hold ran out and someone else booked the slot. The money has to go back.
        await tx.booking.update({ where: { id: message.bookingId }, data: { paymentStatus: 'refund_due', paymentMethod: message.method } });
        this.logger.warn(`Booking ${message.bookingId} was paid after its slot was taken. Marked refund_due.`);
        return 'refund_due';
      }

      // A card booking was waiting on this payment, so its confirmation goes out now. A cash payment at the desk was
      // already confirmed by email when it was booked.
      if (wasWaiting) {
        const full = await tx.booking.findUniqueOrThrow({ where: { id: message.bookingId }, select: BOOKING_EMAIL_SELECT });
        await this.queueConfirmationEmail(tx, full);
      }
      return 'applied';
    });
  }

  async applyRefunded(message: { bookingId: string; hospitalId: string }) {
    return this.prisma.withTenant({ role: 'owner' }, async (tx) => {
      const updated = await tx.booking.updateMany({
        where: { id: message.bookingId, hospitalId: message.hospitalId, paymentStatus: { not: 'refunded' } },
        data: { paymentStatus: 'refunded' },
      });
      return updated.count > 0 ? 'applied' : 'skipped';
    });
  }

  // The hospital's Stripe account can take cards, or no longer can. Older copies are skipped.
  async applyCardPayments(message: { hospitalId: string; version: number; enabled: boolean }) {
    return this.prisma.withTenant({ role: 'owner' }, async (tx) => {
      const updated = await tx.hospital.updateMany({
        where: { id: message.hospitalId, cardPaymentsVersion: { lt: BigInt(message.version) } },
        data: { cardPaymentsEnabled: message.enabled, cardPaymentsVersion: BigInt(message.version) },
      });
      return updated.count > 0 ? 'applied' : 'skipped';
    });
  }

  // Cancels card bookings whose hold ran out without a payment, so their slots are free again. One statement, so running
  // it in every replica at once is harmless.
  async releaseExpiredHolds(now = new Date()): Promise<number> {
    try {
      const cutoff = new Date(now.getTime() - EXPIRY_GRACE_MINUTES * 60_000);
      const released = await this.prisma.withTenant({ role: 'owner' }, (tx) =>
        tx.booking.updateMany({
          where: { status: 'pending_payment', holdExpiresAt: { lt: cutoff } },
          data: { status: 'cancelled', paymentStatus: 'expired' },
        }),
      );
      if (released.count > 0) this.logger.log(`Released ${released.count} unpaid card booking hold(s)`);
      return released.count;
    } catch (err) {
      this.logger.warn(`Hold release skipped: ${err instanceof Error ? err.message : String(err)}`);
      return 0;
    }
  }
}
