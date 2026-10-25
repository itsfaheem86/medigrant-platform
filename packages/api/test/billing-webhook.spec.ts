// Stripe webhook checks: signature verification and the state changes each event causes.
// Uses Stripe's test header helper, so no network call is made. Needs the seeded database.
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import Stripe from 'stripe';
import { applyStripeEvent } from '../src/billing/apply-stripe-event';
import { PrismaClient } from '../src/generated/prisma/client';
import { withTenant } from '../src/tenant/with-tenant';

const SECRET = 'whsec_unit_test_only';
// Only used to build and verify signatures. No request leaves the machine.
const stripe = new Stripe('sk_test_unit_only');
const owner = { role: 'owner' as const };

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_APP_URL! }),
});

function signedEvent(type: string, object: object): Stripe.Event {
  const payload = JSON.stringify({
    id: `evt_${Math.random().toString(36).slice(2)}`,
    object: 'event',
    type,
    data: { object },
    livemode: false,
    created: Math.floor(Date.now() / 1000),
  });
  const header = stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET });
  return stripe.webhooks.constructEvent(payload, header, SECRET);
}

describe('Stripe webhook', () => {
  const slug = `billing-test-${Date.now()}`;
  const subscriptionId = `sub_test_${Date.now()}`;
  const customerId = `cus_test_${Date.now()}`;
  let hospitalId: string;

  beforeAll(async () => {
    await db.$connect();
    const free = await withTenant(db, owner, (tx) => tx.plan.findUniqueOrThrow({ where: { code: 'free' } }));
    const hospital = await withTenant(db, owner, (tx) =>
      tx.hospital.create({
        data: {
          name: 'Billing Test Clinic',
          slug,
          timezone: 'UTC',
          status: 'pending',
          publicKey: `pk_billing_${Date.now()}`,
          allowedOrigins: [],
        },
      }),
    );
    hospitalId = hospital.id;
    await withTenant(db, owner, (tx) =>
      tx.subscription.create({ data: { hospitalId, planId: free.id, status: 'incomplete' } }),
    );
  });

  afterAll(async () => {
    await withTenant(db, owner, async (tx) => {
      await tx.subscription.deleteMany({ where: { hospitalId } });
      await tx.hospital.delete({ where: { id: hospitalId } });
    });
    await db.$disconnect();
  });

  it('rejects a payload whose signature does not match the secret', () => {
    const payload = JSON.stringify({ id: 'evt_bad', object: 'event', type: 'ping', data: { object: {} } });
    const header = stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET });
    expect(() => stripe.webhooks.constructEvent(payload, header, 'whsec_wrong')).toThrow();
  });

  it('activates the hospital and Pro plan when checkout completes', async () => {
    const event = signedEvent('checkout.session.completed', {
      id: 'cs_test_1',
      object: 'checkout.session',
      client_reference_id: hospitalId,
      metadata: { hospitalId },
      customer: customerId,
      subscription: subscriptionId,
    });

    expect(await applyStripeEvent(db, event)).toBe('applied');

    const hospital = await withTenant(db, owner, (tx) => tx.hospital.findUniqueOrThrow({ where: { id: hospitalId } }));
    const subscription = await withTenant(db, owner, (tx) =>
      tx.subscription.findUniqueOrThrow({ where: { hospitalId }, include: { plan: true } }),
    );
    expect(hospital.status).toBe('active');
    expect(subscription.plan.code).toBe('pro');
    expect(subscription.status).toBe('active');
    expect(subscription.stripeSubscriptionId).toBe(subscriptionId);
    expect(subscription.stripeCustomerId).toBe(customerId);
  });

  it('marks the subscription past due when Stripe reports a failed payment', async () => {
    const event = signedEvent('customer.subscription.updated', { id: subscriptionId, object: 'subscription', status: 'past_due' });
    expect(await applyStripeEvent(db, event)).toBe('applied');

    const subscription = await withTenant(db, owner, (tx) => tx.subscription.findUniqueOrThrow({ where: { hospitalId } }));
    expect(subscription.status).toBe('past_due');
  });

  it('falls back to Free when the subscription is deleted, and keeps the hospital active', async () => {
    const event = signedEvent('customer.subscription.deleted', { id: subscriptionId, object: 'subscription', status: 'canceled' });
    expect(await applyStripeEvent(db, event)).toBe('applied');

    const subscription = await withTenant(db, owner, (tx) =>
      tx.subscription.findUniqueOrThrow({ where: { hospitalId }, include: { plan: true } }),
    );
    const hospital = await withTenant(db, owner, (tx) => tx.hospital.findUniqueOrThrow({ where: { id: hospitalId } }));
    expect(subscription.plan.code).toBe('free');
    expect(subscription.status).toBe('canceled');
    expect(hospital.status).toBe('active');
  });

  it('ignores event types it does not handle', async () => {
    const event = signedEvent('product.created', { id: 'prod_1', object: 'product' });
    expect(await applyStripeEvent(db, event)).toBe('ignored');
  });
});
