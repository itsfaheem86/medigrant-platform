import { PrismaService } from '../prisma/prisma.service';

// The plan copy that the payments service sends us. The payments service is the source of truth for everything about a
// subscription; this copy holds only what the API's own checks need: the plan, its status, and the hospital's activation.
//
// Each message carries the payments service's version of the row. A message that is not newer than the stored one is
// skipped, so duplicates and late arrivals are harmless.

export type SubscriptionMessage = {
  id: string;
  type: 'subscription.updated';
  hospitalId: string;
  version: number;
  plan: 'free' | 'pro';
  status: 'incomplete' | 'active' | 'past_due' | 'canceled';
  activate: boolean;
  eventId: string | null;
  updatedBy: string;
};

// A booking was paid, by card through Stripe or in cash at the desk. The payments service holds the money's details.
export type BookingPaidMessage = {
  id: string;
  type: 'booking.paid';
  bookingId: string;
  hospitalId: string;
  method: 'card' | 'cash';
  paidAt: string;
};

export type BookingRefundedMessage = { id: string; type: 'booking.refunded'; bookingId: string; hospitalId: string };

// The hospital's Stripe account can take card payments, or no longer can.
export type CardPaymentsMessage = { id: string; type: 'hospital.card_payments'; hospitalId: string; version: number; enabled: boolean };

export type BillingMessage = SubscriptionMessage | BookingPaidMessage | BookingRefundedMessage | CardPaymentsMessage;

export class MalformedBillingMessage extends Error {}

// Checks the shape of a message before anything is written. A message that fails here can never succeed, so it is dropped.
export function parseBillingMessage(raw: string): BillingMessage {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new MalformedBillingMessage('Not JSON');
  }
  const m = (value ?? {}) as Record<string, unknown>;
  if (typeof m.hospitalId !== 'string') throw new MalformedBillingMessage('Missing hospitalId');
  const positiveVersion = typeof m.version === 'number' && Number.isInteger(m.version) && m.version >= 1;

  switch (m.type) {
    case 'subscription.updated':
      if (!positiveVersion) throw new MalformedBillingMessage('Missing version');
      if (m.plan !== 'free' && m.plan !== 'pro') throw new MalformedBillingMessage('Unknown plan');
      return m as SubscriptionMessage;
    case 'booking.paid':
      if (typeof m.bookingId !== 'string') throw new MalformedBillingMessage('Missing bookingId');
      if (m.method !== 'card' && m.method !== 'cash') throw new MalformedBillingMessage('Unknown payment method');
      if (typeof m.paidAt !== 'string' || Number.isNaN(Date.parse(m.paidAt))) throw new MalformedBillingMessage('Missing paidAt');
      return m as BookingPaidMessage;
    case 'booking.refunded':
      if (typeof m.bookingId !== 'string') throw new MalformedBillingMessage('Missing bookingId');
      return m as BookingRefundedMessage;
    case 'hospital.card_payments':
      if (!positiveVersion) throw new MalformedBillingMessage('Missing version');
      if (typeof m.enabled !== 'boolean') throw new MalformedBillingMessage('Missing enabled');
      return m as CardPaymentsMessage;
    default:
      throw new MalformedBillingMessage(`Unknown message type ${String(m.type)}`);
  }
}

// Applies one message. Returns 'applied', or 'skipped' when the stored copy is already at this version or newer.
// Throws when the hospital's subscription row is not here yet, so the message is delivered again later.
export function applyBillingMessage(prisma: PrismaService, message: SubscriptionMessage): Promise<'applied' | 'skipped'> {
  return prisma.withTenant({ role: 'owner' }, async (tx) => {
    // The audit triggers record who changed the row. The payments service is the one that decided the change.
    await tx.$queryRaw`SELECT set_config('app.event_id', ${message.eventId ?? ''}, true), set_config('app.updated_by', ${message.updatedBy}, true)`;

    const row = await tx.subscription.findUnique({ where: { hospitalId: message.hospitalId }, select: { id: true, syncedVersion: true } });
    if (!row) throw new Error(`No subscription for hospital ${message.hospitalId} yet`);
    if (BigInt(message.version) <= row.syncedVersion) return 'skipped';

    const plan = await tx.plan.findUniqueOrThrow({ where: { code: message.plan } });
    await tx.subscription.update({
      where: { id: row.id },
      data: {
        planId: plan.id,
        status: message.status,
        syncedVersion: BigInt(message.version),
        eventId: message.eventId,
        updatedBy: message.updatedBy,
      },
    });
    // A checkout that completed activates a hospital that was waiting for payment. Any other status is left alone.
    if (message.activate) {
      await tx.hospital.updateMany({ where: { id: message.hospitalId, status: 'pending' }, data: { status: 'active' } });
    }
    return 'applied';
  });
}
