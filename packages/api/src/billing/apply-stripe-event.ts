import type Stripe from 'stripe';
import { PrismaClient } from '../generated/prisma/client';
import { withTenant } from '../tenant/with-tenant';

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

// Applies one verified Stripe event. Runs as the owner context because webhooks are
// platform-level and carry no hospital session. Signature checks happen before this.
export async function applyStripeEvent(db: PrismaClient, event: Stripe.Event): Promise<'applied' | 'ignored'> {
  const owner = { role: 'owner' as const };

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session;
    const hospitalId = session.metadata?.hospitalId ?? session.client_reference_id;
    if (!hospitalId) return 'ignored';

    const pro = await withTenant(db, owner, (tx) => tx.plan.findUniqueOrThrow({ where: { code: 'pro' } }));
    await withTenant(db, owner, async (tx) => {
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
    });
    return 'applied';
  }

  if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
    const sub = event.data.object as Stripe.Subscription;

    if (event.type === 'customer.subscription.deleted') {
      // Cancelled Pro falls back to Free. The hospital stays active.
      const free = await withTenant(db, owner, (tx) => tx.plan.findUniqueOrThrow({ where: { code: 'free' } }));
      await withTenant(db, owner, (tx) =>
        tx.subscription.updateMany({
          where: { stripeSubscriptionId: sub.id },
          data: { planId: free.id, status: 'canceled' },
        }),
      );
    } else {
      await withTenant(db, owner, (tx) =>
        tx.subscription.updateMany({
          where: { stripeSubscriptionId: sub.id },
          data: { status: mapSubscriptionStatus(sub.status) },
        }),
      );
    }
    return 'applied';
  }

  return 'ignored';
}
