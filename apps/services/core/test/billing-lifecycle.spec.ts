// End-of-subscription handling: saved cards are removed when Stripe ends a subscription, and the hourly check corrects
// a subscription whose final webhook went missing. Stripe is replaced with stubs. Needs the database, not seeded data.
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import type Stripe from 'stripe';
import { applyStripeEvent } from '../src/billing/apply-stripe-event';
import { reconcileLapsedSubscriptions } from '../src/billing/reconcile-lapsed';
import { PrismaClient } from '../src/generated/prisma/client';
import { withTenant } from '../src/tenant/with-tenant';

const owner = { role: 'owner' as const };
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_APP_URL! }),
});

describe('Subscription end of life', () => {
  const stamp = Date.now();
  const customerId = `cus_life_${stamp}`;
  let hospitalId: string;
  let proId: string;

  beforeAll(async () => {
    await db.$connect();
    const [free, pro] = await withTenant(db, owner, (tx) =>
      Promise.all([tx.plan.findUniqueOrThrow({ where: { code: 'free' } }), tx.plan.findUniqueOrThrow({ where: { code: 'pro' } })]),
    );
    proId = pro.id;
    const hospital = await withTenant(db, owner, (tx) =>
      tx.hospital.create({
        data: { name: 'Lifecycle Clinic', slug: `life-${stamp}`, timezone: 'UTC', status: 'active', publicKey: `pk_life_${stamp}`, allowedOrigins: [] },
      }),
    );
    hospitalId = hospital.id;
    await withTenant(db, owner, (tx) => tx.subscription.create({ data: { hospitalId, planId: free.id, status: 'incomplete' } }));
  });

  afterAll(async () => {
    await withTenant(db, owner, async (tx) => {
      await tx.subscription.deleteMany({ where: { hospitalId } });
      await tx.hospital.delete({ where: { id: hospitalId } });
    });
    await db.$disconnect();
  });

  async function setSubscription(data: Record<string, unknown>) {
    await withTenant(db, owner, (tx) => tx.subscription.update({ where: { hospitalId }, data }));
  }

  async function currentRow() {
    return withTenant(db, owner, (tx) =>
      tx.subscription.findUniqueOrThrow({ where: { hospitalId }, include: { plan: true } }),
    );
  }

  it('removes the saved cards when Stripe ends the subscription', async () => {
    const subId = `sub_life_end_${stamp}`;
    await setSubscription({ planId: proId, status: 'active', stripeSubscriptionId: subId, stripeCustomerId: customerId });

    const detached: string[] = [];
    const stripeStub = {
      subscriptions: { list: async () => ({ data: [] }) },
      paymentMethods: {
        list: async () => ({ data: [{ id: 'pm_one' }, { id: 'pm_two' }] }),
        detach: async (id: string) => {
          detached.push(id);
          return { id };
        },
      },
    } as unknown as Stripe;

    const event = {
      id: `evt_life_end_${stamp}`,
      type: 'customer.subscription.deleted',
      data: { object: { id: subId, customer: customerId, status: 'canceled' } },
    } as unknown as Stripe.Event;

    expect(await applyStripeEvent(db, event, stripeStub)).toBe('applied');
    expect(detached).toEqual(['pm_one', 'pm_two']);
    const row = await currentRow();
    expect(row.plan.code).toBe('free');
    expect(row.status).toBe('canceled');
  });

  it('keeps the cards when the customer still has another live subscription', async () => {
    const subId = `sub_life_keep_${stamp}`;
    await setSubscription({ planId: proId, status: 'active', stripeSubscriptionId: subId });

    const detached: string[] = [];
    const stripeStub = {
      subscriptions: { list: async () => ({ data: [{ id: 'sub_other_live' }] }) },
      paymentMethods: {
        list: async () => ({ data: [{ id: 'pm_one' }] }),
        detach: async (id: string) => {
          detached.push(id);
          return { id };
        },
      },
    } as unknown as Stripe;

    const event = {
      id: `evt_life_keep_${stamp}`,
      type: 'customer.subscription.deleted',
      data: { object: { id: subId, customer: customerId, status: 'canceled' } },
    } as unknown as Stripe.Event;

    expect(await applyStripeEvent(db, event, stripeStub)).toBe('applied');
    expect(detached).toEqual([]);
  });

  // Runs the check with a Stripe stub that reports the given state for every subscription.
  function reconcileWith(remote: Partial<Stripe.Subscription>) {
    const stripeStub = { subscriptions: { retrieve: async () => remote } } as unknown as Stripe;
    return reconcileLapsedSubscriptions(db, () => stripeStub);
  }

  it('moves a lapsed subscription to Free when Stripe says it has ended', async () => {
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    await setSubscription({
      planId: proId,
      status: 'active',
      stripeSubscriptionId: `sub_life_lapsed_${stamp}`,
      cancelAtPeriodEnd: true,
      currentPeriodEnd: twoDaysAgo,
    });

    const fixed = await reconcileWith({ status: 'canceled' });
    expect(fixed).toBeGreaterThanOrEqual(1);
    const row = await currentRow();
    expect(row.plan.code).toBe('free');
    expect(row.status).toBe('canceled');
    expect(row.cancelAtPeriodEnd).toBe(false);
    expect(row.updatedBy).toBe('system:expiry-check');
  });

  it('keeps Pro when Stripe says the subscription is still running', async () => {
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    const nextMonth = Math.floor((Date.now() + 30 * 24 * 60 * 60 * 1000) / 1000);
    await setSubscription({
      planId: proId,
      status: 'active',
      stripeSubscriptionId: `sub_life_resumed_${stamp}`,
      cancelAtPeriodEnd: true,
      currentPeriodEnd: twoDaysAgo,
    });

    await reconcileWith({ status: 'active', cancel_at_period_end: false, current_period_end: nextMonth } as never);
    const row = await currentRow();
    expect(row.plan.code).toBe('pro');
    expect(row.status).toBe('active');
    expect(row.cancelAtPeriodEnd).toBe(false);
    expect(row.currentPeriodEnd?.getTime()).toBe(nextMonth * 1000);
  });
});
