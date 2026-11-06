import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { insertOutboxRow } from './outbox';

export type BookingEmail = {
  to: string;
  patientName: string;
  doctorName: string;
  hospitalName: string;
  when: string;
  receiptUrl: string;
  joinUrl?: string;
  // The fee and how it stands, for example "$50.00, paid by card". Absent for a free booking.
  payment?: string;
};

// Emails are never sent from a request. Each method writes the email into the outbox inside the caller's transaction,
// so it exists only if that change was saved. EmailRelay publishes it to the notification queue after the commit.
@Injectable()
export class MailerService {
  queueBookingConfirmation(tx: Prisma.TransactionClient, hospitalId: string | null, booking: BookingEmail): Promise<void> {
    const { to, ...data } = booking;
    return this.queue(tx, hospitalId, 'booking_confirmation', to, data);
  }

  queueBookingMoved(
    tx: Prisma.TransactionClient,
    hospitalId: string | null,
    booking: BookingEmail & { previousWhen: string },
  ): Promise<void> {
    const { to, ...data } = booking;
    return this.queue(tx, hospitalId, 'booking_moved', to, data);
  }

  queuePasswordReset(tx: Prisma.TransactionClient, hospitalId: string | null, to: string, link: string): Promise<void> {
    return this.queue(tx, hospitalId, 'password_reset', to, { link });
  }

  queueWebhookAlert(
    tx: Prisma.TransactionClient,
    to: string,
    alert: { eventId: string; eventType: string; status: 'failed' | 'review'; error: string; dashboardUrl: string },
  ): Promise<void> {
    return this.queue(tx, null, 'webhook_alert', to, alert);
  }

  private async queue(
    tx: Prisma.TransactionClient,
    hospitalId: string | null,
    type: string,
    to: string,
    data: Record<string, unknown>,
  ): Promise<void> {
    await insertOutboxRow(tx, { hospitalId, type, to, data });
  }
}
