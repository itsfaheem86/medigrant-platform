import type Stripe from 'stripe';
import { PrismaClient } from '../generated/prisma/client';
import { withTenant } from '../tenant/with-tenant';
import { mapSubscriptionStatus, periodEndOf } from './apply-stripe-event';

// Stripe retries a webhook for up to about three days, but most arrive within minutes. A day of grace means this only
// acts on subscriptions whose final webhook really went missing.
export const LAPSE_GRACE_MS = 24 * 60 * 60 * 1000;

// Safety net for a missed final webhook. Finds subscriptions that were set to cancel and whose paid period ended more
// than a day ago, asks Stripe for the real state, and brings our record in line. It never downgrades on a guess: if
// Stripe says the subscription is still running (for example, it was resumed and that webhook was missed), the record
// is corrected the other way. Returns how many subscriptions were corrected.
// Kept free of Nest imports so it can be tested. getStripe is only called when there is something to check.
export async function reconcileLapsedSubscriptions(
  db: PrismaClient,
  getStripe: () => Stripe,
  now = new Date(),
): Promise<number> {
  const owner = { role: 'owner' as const };
  const cutoff = new Date(now.getTime() - LAPSE_GRACE_MS);
  const lapsed = await withTenant(db, owner, (tx) =>
    tx.subscription.findMany({
      where: { cancelAtPeriodEnd: true, currentPeriodEnd: { lt: cutoff }, stripeSubscriptionId: { not: null } },
      select: { id: true, stripeSubscriptionId: true },
    }),
  );
  if (lapsed.length === 0) return 0;

  const stripe = getStripe();
  let fixed = 0;
  for (const row of lapsed) {
    const remote = await stripe.subscriptions.retrieve(row.stripeSubscriptionId!);
    const ended = remote.status === 'canceled' || remote.status === 'incomplete_expired';

    await withTenant(db, owner, async (tx) => {
      // The audit history records this change as coming from the check, not from a person or a webhook.
      await tx.$queryRaw`SELECT set_config('app.updated_by', 'system:expiry-check', true)`;
      if (ended) {
        const free = await tx.plan.findUniqueOrThrow({ where: { code: 'free' } });
        await tx.subscription.update({
          where: { id: row.id },
          data: { planId: free.id, status: 'canceled', cancelAtPeriodEnd: false },
        });
      } else {
        await tx.subscription.update({
          where: { id: row.id },
          data: {
            status: mapSubscriptionStatus(remote.status),
            cancelAtPeriodEnd: remote.cancel_at_period_end === true,
            currentPeriodEnd: periodEndOf(remote),
          },
        });
      }
    });
    fixed += 1;
  }
  return fixed;
}
