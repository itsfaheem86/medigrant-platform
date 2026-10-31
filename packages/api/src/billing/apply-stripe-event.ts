import type Stripe from 'stripe';
import { PrismaClient } from '../generated/prisma/client';
import { withTenant } from '../tenant/with-tenant';
import { recordPaymentAudit } from './payment-audit';

type OurSubscriptionStatus = 'incomplete' | 'active' | 'past_due' | 'canceled';

// Stripe states mapped onto ours. Anything unrecognised stays incomplete until Stripe settles it.
export function mapSubscriptionStatus(status: Stripe.Subscription.Status): OurSubscriptionStatus {
  switch (status) {
    case 'active':
    case 'trialing':
      return 'active';
    case 'past_due':
    case 'unpaid':
      return 'past_due';
    case 'canceled':
    case 'incomplete_expired':
      return 'canceled';
    default:
      return 'incomplete';
  }
}

function idOf(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === 'string' ? value : value.id;
}

// 'duplicate' means Stripe sent an event we already applied. Stripe retries and repeats deliveries, so this is normal.
export type StripeEventResult = 'applied' | 'ignored' | 'duplicate';

// Applies one verified Stripe event. The state change and its audit row commit in one transaction, so a change
// is never applied without a record of it. Runs as the owner context because webhooks are platform-level.
// Signature checks happen before this.
export async function applyStripeEvent(db: PrismaClient, event: Stripe.Event): Promise<StripeEventResult> {
  const owner = { role: 'owner' as const };

  return withTenant(db, owner, async (tx) => {
    const seen = await tx.paymentAudit.findUnique({ where: { stripeEventId: event.id }, select: { id: true } });
    if (seen) return 'duplicate';

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      const hospitalId = session.metadata?.hospitalId ?? session.client_reference_id;
      if (!hospitalId) return 'ignored';

      const before = await tx.subscription.findUnique({ where: { hospitalId }, include: { plan: true } });
      const pro = await tx.plan.findUniqueOrThrow({ where: { code: 'pro' } });
      await tx.subscription.updateMany({
        where: { hospitalId },
        data: {
          planId: pro.id,
          status: 'active',
          stripeCustomerId: idOf(session.customer),
          stripeSubscriptionId: idOf(session.subscription),
        },
      });
      await tx.hospital.update({ where: { id: hospitalId }, data: { status: 'active' } });
      await recordPaymentAudit(tx, {
        hospitalId,
        source: 'stripe_webhook',
        action: 'checkout_completed',
        status: 'applied',
        eventType: event.type,
        stripeEventId: event.id,
        stripeObjectId: session.id,
        planBefore: before?.plan.code ?? null,
        planAfter: 'pro',
        subscriptionStatusBefore: before?.status ?? null,
        subscriptionStatusAfter: 'active',
      });
      return 'applied';
    }

    if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
      const sub = event.data.object as Stripe.Subscription;
      const before = await tx.subscription.findFirst({
        where: { stripeSubscriptionId: sub.id },
        include: { plan: true },
      });
      // A subscription we have no record of changes nothing, so there is nothing to audit.
      if (!before) return 'ignored';

      if (event.type === 'customer.subscription.deleted') {
        // Cancelled Pro falls back to Free. The hospital stays active.
        const free = await tx.plan.findUniqueOrThrow({ where: { code: 'free' } });
        await tx.subscription.update({
          where: { id: before.id },
          data: { planId: free.id, status: 'canceled' },
        });
        await recordPaymentAudit(tx, {
          hospitalId: before.hospitalId,
          source: 'stripe_webhook',
          action: 'subscription_deleted',
          status: 'applied',
          eventType: event.type,
          stripeEventId: event.id,
          stripeObjectId: sub.id,
          planBefore: before.plan.code,
          planAfter: 'free',
          subscriptionStatusBefore: before.status,
          subscriptionStatusAfter: 'canceled',
        });
        return 'applied';
      }

      const status = mapSubscriptionStatus(sub.status);
      await tx.subscription.update({ where: { id: before.id }, data: { status } });
      await recordPaymentAudit(tx, {
        hospitalId: before.hospitalId,
        source: 'stripe_webhook',
        action: 'subscription_updated',
        status: 'applied',
        eventType: event.type,
        stripeEventId: event.id,
        stripeObjectId: sub.id,
        planBefore: before.plan.code,
        planAfter: before.plan.code,
        subscriptionStatusBefore: before.status,
        subscriptionStatusAfter: status,
        detail: { stripeStatus: sub.status },
      });
      return 'applied';
    }

    return 'ignored';
  });
}
