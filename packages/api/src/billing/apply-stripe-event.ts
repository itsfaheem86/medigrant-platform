import type Stripe from 'stripe';
import { Prisma, PrismaClient } from '../generated/prisma/client';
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

// Stripe moved these fields between API versions, so each reader checks the older location first, then the newer one.
type LooseInvoice = {
  subscription?: string | { id: string } | null;
  payment_intent?: string | { id: string } | null;
  parent?: { subscription_details?: { subscription?: string | { id: string } | null } | null } | null;
};

function subscriptionOfInvoice(invoice: Stripe.Invoice): string | null {
  const loose = invoice as unknown as LooseInvoice;
  return idOf(loose.subscription ?? loose.parent?.subscription_details?.subscription);
}

function paymentIntentOfInvoice(invoice: Stripe.Invoice): string | null {
  return idOf((invoice as unknown as LooseInvoice).payment_intent);
}

function invoiceOfCharge(charge: Stripe.Charge): string | null {
  return idOf((charge as unknown as { invoice?: string | { id: string } | null }).invoice);
}

// Thrown when a hospital already has a live subscription and Stripe reports a different one. The transaction rolls
// back, so the existing link is never overwritten. The webhook marks the event 'review'.
export class DuplicateSubscriptionError extends Error {
  constructor(
    readonly hospitalId: string,
    readonly existingSubscriptionId: string,
    readonly incomingSubscriptionId: string,
  ) {
    super(
      `Hospital ${hospitalId} already has live subscription ${existingSubscriptionId}; ${incomingSubscriptionId} needs review`,
    );
  }
}

// The end of the paid period. Stripe moved this field between API versions, so both places are checked.
export function periodEndOf(sub: Stripe.Subscription): Date | null {
  const loose = sub as unknown as { current_period_end?: number; items?: { data?: { current_period_end?: number }[] } };
  const seconds = loose.current_period_end ?? loose.items?.data?.[0]?.current_period_end;
  return seconds ? new Date(seconds * 1000) : null;
}

// Removes the saved cards from a Stripe customer once its subscription has ended. The customer itself stays, because
// past invoices belong to it. Skipped if the customer still has another live subscription, which still needs a card.
// A failure here never undoes the downgrade.
async function detachCards(stripe: Stripe, customerId: string): Promise<void> {
  try {
    const live = await stripe.subscriptions.list({ customer: customerId, status: 'active', limit: 1 });
    if (live.data.length > 0) return;
    const cards = await stripe.paymentMethods.list({ customer: customerId, type: 'card', limit: 100 });
    for (const card of cards.data) {
      await stripe.paymentMethods.detach(card.id).catch(() => undefined);
    }
  } catch {
    // Stripe could not be reached. The cards stay, and the downgrade still stands.
  }
}

type LinkableRow = { hospitalId: string; stripeSubscriptionId: string | null; status: string };

function assertCanLink(row: LinkableRow, incomingSubscriptionId: string): void {
  const live = row.status === 'active' || row.status === 'past_due';
  if (live && row.stripeSubscriptionId && row.stripeSubscriptionId !== incomingSubscriptionId) {
    throw new DuplicateSubscriptionError(row.hospitalId, row.stripeSubscriptionId, incomingSubscriptionId);
  }
}

// Finds our row for a Stripe subscription. If the checkout event hasn't been applied yet, asks Stripe which hospital
// the subscription belongs to (we set that when we created it) and links it now. Returns null if it can't be linked.
async function findOrLinkSubscription(
  tx: Prisma.TransactionClient,
  stripe: Stripe | undefined,
  stripeSubscriptionId: string,
) {
  const linked = await tx.subscription.findFirst({ where: { stripeSubscriptionId } });
  if (linked || !stripe) return linked;

  const remote = await stripe.subscriptions.retrieve(stripeSubscriptionId);
  const hospitalId = remote.metadata?.hospitalId;
  if (!hospitalId) return null;

  const row = await tx.subscription.findUnique({ where: { hospitalId } });
  if (!row) return null;
  assertCanLink(row, stripeSubscriptionId);

  return tx.subscription.update({
    where: { id: row.id },
    data: { stripeSubscriptionId, stripeCustomerId: idOf(remote.customer) ?? row.stripeCustomerId },
  });
}

// 'applied' means the event changed our data. 'ignored' means it's a type we don't handle, or it refers to
// something that isn't ours. Repeated deliveries are handled before this runs, in claimWebhookEvent.
export type StripeEventResult = 'applied' | 'ignored';

// Applies one verified Stripe event in one transaction. The triggers in the audit schema record every row this writes,
// stamped with the Stripe event ID and 'stripe:webhook', taken from the two settings below.
// Handlers must be safe to run twice: if recording the outcome fails after the change, Stripe retries the event.
// `stripe` is needed only for out-of-order events, where a subscription must be looked up at Stripe.
export async function applyStripeEvent(
  db: PrismaClient,
  event: Stripe.Event,
  stripe?: Stripe,
): Promise<StripeEventResult> {
  const owner = { role: 'owner' as const };

  return withTenant(db, owner, async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.event_id', ${event.id}, true), set_config('app.updated_by', 'stripe:webhook', true)`;

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      const hospitalId = session.metadata?.hospitalId ?? session.client_reference_id;
      if (!hospitalId) return 'ignored';

      const row = await tx.subscription.findUnique({ where: { hospitalId } });
      if (!row) return 'ignored';

      const stripeSubscriptionId = idOf(session.subscription);
      if (stripeSubscriptionId) assertCanLink(row, stripeSubscriptionId);

      // A missing ID in the event leaves the stored one alone. Only a present ID is written.
      const pro = await tx.plan.findUniqueOrThrow({ where: { code: 'pro' } });
      await tx.subscription.update({
        where: { id: row.id },
        data: {
          planId: pro.id,
          status: 'active',
          stripeCustomerId: idOf(session.customer) ?? undefined,
          stripeSubscriptionId: stripeSubscriptionId ?? undefined,
        },
      });
      await tx.hospital.update({ where: { id: hospitalId }, data: { status: 'active' } });

      // The checkout event has no period end, so ask Stripe for it. The period end is shown on the billing page.
      if (stripe && stripeSubscriptionId) {
        const remote = await stripe.subscriptions.retrieve(stripeSubscriptionId);
        await tx.subscription.update({ where: { id: row.id }, data: { currentPeriodEnd: periodEndOf(remote) } });
      }
      return 'applied';
    }

    if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
      const sub = event.data.object as Stripe.Subscription;
      const existing = await findOrLinkSubscription(tx, stripe, sub.id);
      // A subscription that isn't ours changes nothing.
      if (!existing) return 'ignored';

      if (event.type === 'customer.subscription.deleted') {
        // Cancelled Pro falls back to Free. The hospital stays active.
        const free = await tx.plan.findUniqueOrThrow({ where: { code: 'free' } });
        await tx.subscription.update({
          where: { id: existing.id },
          data: { planId: free.id, status: 'canceled', cancelAtPeriodEnd: false },
        });
        const customerId = idOf(sub.customer) ?? existing.stripeCustomerId;
        if (stripe && customerId) await detachCards(stripe, customerId);
        return 'applied';
      }

      // Skip the write when nothing changed, so the history only holds real changes.
      const status = mapSubscriptionStatus(sub.status);
      const cancelAtPeriodEnd = sub.cancel_at_period_end === true;
      const periodEnd = periodEndOf(sub);
      const periodChanged = (periodEnd?.getTime() ?? null) !== (existing.currentPeriodEnd?.getTime() ?? null);
      if (status !== existing.status || cancelAtPeriodEnd !== existing.cancelAtPeriodEnd || periodChanged) {
        await tx.subscription.update({
          where: { id: existing.id },
          data: { status, cancelAtPeriodEnd, currentPeriodEnd: periodEnd },
        });
      }
      return 'applied';
    }

    if (event.type === 'invoice.paid' || event.type === 'invoice.payment_failed') {
      const invoice = event.data.object as Stripe.Invoice;
      const stripeSubscriptionId = subscriptionOfInvoice(invoice);
      // One-off invoices have no subscription, so there's nothing for us to link them to.
      if (!stripeSubscriptionId) return 'ignored';

      const subscription = await findOrLinkSubscription(tx, stripe, stripeSubscriptionId);
      // Not linkable yet. Throwing makes Stripe retry this one later.
      if (!subscription) throw new Error(`No subscription ${stripeSubscriptionId} for invoice ${invoice.id} yet`);

      const paid = event.type === 'invoice.paid';
      const status = paid ? 'paid' : 'failed';
      const paidAt = paid ? new Date((invoice.status_transitions?.paid_at ?? Math.floor(Date.now() / 1000)) * 1000) : null;
      const amountCents = paid ? invoice.amount_paid : invoice.amount_due;
      const stripePaymentIntentId = paymentIntentOfInvoice(invoice);

      await tx.payment.upsert({
        where: { stripeInvoiceId: invoice.id },
        create: {
          hospitalId: subscription.hospitalId,
          subscriptionId: subscription.id,
          stripeInvoiceId: invoice.id,
          stripePaymentIntentId,
          amountCents,
          currency: invoice.currency,
          status,
          paidAt,
        },
        update: { status, paidAt, amountCents, stripePaymentIntentId },
      });
      return 'applied';
    }

    if (event.type === 'charge.refunded') {
      const charge = event.data.object as Stripe.Charge;
      const stripeInvoiceId = invoiceOfCharge(charge);
      if (!stripeInvoiceId) return 'ignored';

      const payment = await tx.payment.findUnique({ where: { stripeInvoiceId } });
      // The payment may not be recorded yet, so Stripe retries.
      if (!payment) throw new Error(`No payment for invoice ${stripeInvoiceId} yet, refund ${charge.id}`);
      if (payment.status !== 'refunded') {
        await tx.payment.update({ where: { id: payment.id }, data: { status: 'refunded' } });
      }
      return 'applied';
    }

    return 'ignored';
  });
}
