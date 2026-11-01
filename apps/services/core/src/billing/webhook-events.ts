import type Stripe from 'stripe';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

// Records a Stripe event before it is applied. Returns 'duplicate' when the event was already applied or ignored,
// so it must not run again. Returns 'process' for a new event, or one that failed last time and is being retried.
export function claimWebhookEvent(prisma: PrismaService, event: Stripe.Event): Promise<'process' | 'duplicate'> {
  return prisma.withTenant({ role: 'owner' }, async (tx) => {
    const existing = await tx.webhookEvent.findUnique({ where: { stripeEventId: event.id } });
    if (existing) {
      // Applied, ignored, and resolved events are settled. A redelivery must not run them again.
      if (existing.status === 'applied' || existing.status === 'ignored' || existing.status === 'resolved') return 'duplicate';
      await tx.webhookEvent.update({
        where: { id: existing.id },
        data: { status: 'received', attempts: { increment: 1 } },
      });
      return 'process';
    }
    await tx.webhookEvent.create({
      data: {
        stripeEventId: event.id,
        eventType: event.type,
        status: 'received',
        attempts: 1,
        payload: event as unknown as Prisma.InputJsonValue,
      },
    });
    return 'process';
  });
}

// onSaved runs in the same transaction as the status change, so anything it writes (an alert email) exists only if
// the status was saved.
export function markWebhookEvent(
  prisma: PrismaService,
  stripeEventId: string,
  status: 'applied' | 'ignored' | 'failed' | 'review',
  error?: string,
  onSaved?: (tx: Prisma.TransactionClient, row: { attempts: number }) => Promise<void>,
) {
  return prisma.withTenant({ role: 'owner' }, async (tx) => {
    const row = await tx.webhookEvent.update({
      where: { stripeEventId },
      data: { status, error: error ? error.slice(0, 500) : null, processedAt: new Date() },
    });
    if (onSaved) await onSaved(tx, row);
    return row;
  });
}
