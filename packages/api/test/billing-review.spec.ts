// Webhook cases that need a person's decision or careful ordering: a second live subscription, a checkout event with no
// subscription ID, and a subscription event that arrives before its checkout. Needs the database, not the seeded data.
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import type Stripe from 'stripe';
import { applyStripeEvent, DuplicateSubscriptionError } from '../src/billing/apply-stripe-event';
import { PrismaClient } from '../src/generated/prisma/client';
import { withTenant } from '../src/tenant/with-tenant';

const owner = { role: 'owner' as const };
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_APP_URL! }),
});

let eventSeq = 0;
function event(type: string, object: object): Stripe.Event {
  eventSeq += 1;
  return { id: `evt_review_${Date.now()}_${eventSeq}`, object: 'event', type, data: { object } } as unknown as Stripe.Event;
}

describe('Stripe webhook review cases', () => {
  const slug = `billing-review-${Date.now()}`;
  const customerId = `cus_review_${Date.now()}`;
  const firstSubId = `sub_review_first_${Date.now()}`;
  const secondSubId = `sub_review_second_${Date.now()}`;
  const lateSubId = `sub_review_late_${Date.now()}`;
  let hospitalId: string;

  // Stands in for Stripe. Returns the hospital we set as metadata when the subscription was created.
  const stripeStub = {
    subscriptions: {
      retrieve: async (id: string) => ({ id, customer: customerId, metadata: { hospitalId } }),
    },
  } as unknown as Stripe;

  beforeAll(async () => {
    await db.$connect();
    const free = await withTenant(db, owner, (tx) => tx.plan.findUniqueOrThrow({ where: { code: 'free' } }));
    const hospital = await withTenant(db, owner, (tx) =>
      tx.hospital.create({
        data: { name: 'Review Test Clinic', slug, timezone: 'UTC', status: 'pending', publicKey: `pk_review_${Date.now()}`, allowedOrigins: [] },
      }),
    );
    hospitalId = hospital.id;
    await withTenant(db, owner, (tx) =>
      tx.subscription.create({ data: { hospitalId, planId: free.id, status: 'incomplete' } }),
    );
  });

  afterAll(async () => {
    await withTenant(db, owner, async (tx) => {
      await tx.payment.deleteMany({ where: { hospitalId } });
      await tx.subscription.deleteMany({ where: { hospitalId } });
      await tx.hospital.delete({ where: { id: hospitalId } });
    });
    await db.$disconnect();
  });

  it('links the first live subscription on checkout', async () => {
    const checkout = event('checkout.session.completed', {
      id: 'cs_review_1',
      metadata: { hospitalId },
      customer: customerId,
      subscription: firstSubId,
    });
    expect(await applyStripeEvent(db, checkout, stripeStub)).toBe('applied');
    const row = await withTenant(db, owner, (tx) => tx.subscription.findUniqueOrThrow({ where: { hospitalId } }));
    expect(row.stripeSubscriptionId).toBe(firstSubId);
    expect(row.status).toBe('active');
  });

  it('refuses a second live subscription and keeps the first one linked', async () => {
    const checkout = event('checkout.session.completed', {
      id: 'cs_review_2',
      metadata: { hospitalId },
      customer: customerId,
      subscription: secondSubId,
    });
    await expect(applyStripeEvent(db, checkout, stripeStub)).rejects.toBeInstanceOf(DuplicateSubscriptionError);
    const row = await withTenant(db, owner, (tx) => tx.subscription.findUniqueOrThrow({ where: { hospitalId } }));
    expect(row.stripeSubscriptionId).toBe(firstSubId);
  });

  it('does not overwrite the stored subscription when the checkout event has none', async () => {
    const checkout = event('checkout.session.completed', { id: 'cs_review_3', metadata: { hospitalId }, customer: customerId });
    expect(await applyStripeEvent(db, checkout, stripeStub)).toBe('applied');
    const row = await withTenant(db, owner, (tx) => tx.subscription.findUniqueOrThrow({ where: { hospitalId } }));
    expect(row.stripeSubscriptionId).toBe(firstSubId);
  });

  it('links a subscription update that arrives before its checkout, using the metadata at Stripe', async () => {
    // A different hospital's subscription would be refused, so this one is only linked when the row has none yet.
    await withTenant(db, owner, (tx) =>
      tx.subscription.update({ where: { hospitalId }, data: { stripeSubscriptionId: null, status: 'incomplete' } }),
    );
    const update = event('customer.subscription.updated', { id: lateSubId, status: 'past_due', customer: customerId });
    expect(await applyStripeEvent(db, update, stripeStub)).toBe('applied');
    const row = await withTenant(db, owner, (tx) => tx.subscription.findUniqueOrThrow({ where: { hospitalId } }));
    expect(row.stripeSubscriptionId).toBe(lateSubId);
    expect(row.status).toBe('past_due');
  });
});
