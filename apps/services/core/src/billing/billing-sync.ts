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

export class MalformedBillingMessage extends Error {}

// Checks the shape of a message before anything is written. A message that fails here can never succeed, so it is dropped.
export function parseBillingMessage(raw: string): SubscriptionMessage {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new MalformedBillingMessage('Not JSON');
  }
  const m = value as Partial<SubscriptionMessage> & Record<string, unknown>;
  if (typeof m.hospitalId !== 'string' || typeof m.version !== 'number' || !Number.isInteger(m.version) || m.version < 1) {
    throw new MalformedBillingMessage('Missing hospitalId or version');
  }
  if (m.type !== 'subscription.updated') throw new MalformedBillingMessage(`Unknown message type ${String(m.type)}`);
  if (m.plan !== 'free' && m.plan !== 'pro') throw new MalformedBillingMessage('Unknown plan');
  return m as SubscriptionMessage;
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
