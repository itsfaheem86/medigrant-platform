import { createHmac, randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { CORE_DB, NOTIF_DB, PAYMENTS_DB } from '../../support/global-setup';
import { pgClient, URLS, withDatabase } from '../../support/stack';

// Tests that cross service boundaries: sessions checked by the payments service, the access and billing queues, the
// password reset email, and the operator alert. They run in order, because they share the seeded hospital.

const ADMIN = { email: 'admin@riverside.test', password: 'Demo-Pass-123' };
const OWNER = { email: 'owner@medigrant.test', password: 'Demo-Pass-123' };
const WEBHOOK_SECRET = 'whsec_e2e';

async function login(email: string, password: string): Promise<{ status: number; cookie: string; body: unknown }> {
  const res = await fetch(`${URLS.api}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const cookies = res.headers.getSetCookie().map((c) => c.split(';')[0]);
  const body = await res.json().catch(() => null);
  return { status: res.status, cookie: cookies.join('; '), body };
}

async function paymentsGet(path: string, cookie?: string): Promise<number> {
  const res = await fetch(`${URLS.payments}/api/payments${path}`, { headers: cookie ? { Cookie: cookie } : {} });
  return res.status;
}

async function poll<T>(read: () => Promise<T>, done: (value: T) => boolean, timeoutMs = 45_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let value = await read();
  while (!done(value) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1_000));
    value = await read();
  }
  return value;
}

function signedWebhook(payload: string): string {
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac('sha256', WEBHOOK_SECRET).update(`${t}.${payload}`).digest('hex');
  return `t=${t},v1=${v1}`;
}

async function notificationRow(id: string): Promise<{ status: string } | undefined> {
  const client = pgClient(NOTIF_DB);
  await client.connect();
  try {
    const res = await client.query('SELECT status FROM "Notification" WHERE id = $1', [id]);
    return res.rows[0];
  } finally {
    await client.end();
  }
}

test.describe.serial('cross-service', () => {
  let adminCookie = '';
  let riversideId = '';

  test.beforeAll(async () => {
    const core = pgClient(CORE_DB);
    await core.connect();
    const res = await core.query(`SELECT id FROM "Hospital" WHERE slug = 'riverside-medical'`);
    riversideId = res.rows[0].id;
    await core.end();
  });

  test('every service answers its health check', async () => {
    expect((await fetch(`${URLS.api}/health`)).status).toBe(200);
    expect((await fetch(`${URLS.payments}/actuator/health`)).status).toBe(200);
  });

  test('the payments service keeps no internal routes', async () => {
    // Core calls payments for nothing now, so the internal routes were removed.
    const res = await fetch(`${URLS.payments}/api/internal/webhook-events/attention`);
    expect(res.status).toBe(404);
  });

  test('a Stripe webhook without a signature is refused', async () => {
    const res = await fetch(`${URLS.payments}/api/billing/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    expect(res.status).toBe(400);
  });

  test('a Stripe webhook with a wrong signature is refused', async () => {
    const res = await fetch(`${URLS.payments}/api/billing/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Stripe-Signature': 't=1,v1=00' },
      body: '{"id":"evt_bad","type":"customer.created","data":{"object":{}}}',
    });
    expect(res.status).toBe(400);
  });

  test('a correctly signed event the service does not handle is accepted and ignored', async () => {
    const payload = JSON.stringify({ id: `evt_${randomUUID()}`, type: 'customer.created', data: { object: { id: 'cus_e2e' } } });
    const res = await fetch(`${URLS.payments}/api/billing/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Stripe-Signature': signedWebhook(payload) },
      body: payload,
    });
    expect(res.status).toBe(200);
    expect((await res.json()).result).toBe('ignored');
  });

  test('a hospital admin session is accepted by the payments service', async () => {
    const session = await login(ADMIN.email, ADMIN.password);
    expect(session.status).toBe(200);
    adminCookie = session.cookie;
    expect(await paymentsGet('/hospital/subscription', adminCookie)).toBe(200);
  });

  test('the payments service refuses a request with no session', async () => {
    expect(await paymentsGet('/hospital/subscription')).toBe(401);
  });

  test('the owner-only routes refuse a hospital admin', async () => {
    expect(await paymentsGet('/platform/revenue', adminCookie)).toBe(403);
  });

  test('the owner session reaches the owner-only routes', async () => {
    const owner = await login(OWNER.email, OWNER.password);
    expect(owner.status).toBe(200);
    expect(await paymentsGet('/platform/revenue', owner.cookie)).toBe(200);
  });

  test('a password change ends the sessions issued before it, in the payments service too', async () => {
    const before = await login(ADMIN.email, ADMIN.password);
    const change = await fetch(`${URLS.api}/admin/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: before.cookie },
      body: JSON.stringify({ currentPassword: ADMIN.password, newPassword: 'Demo-Pass-456' }),
    });
    expect(change.status).toBe(200);

    expect(await poll(() => paymentsGet('/hospital/subscription', before.cookie), (s) => s === 401, 30_000)).toBe(401);

    try {
      const after = await login(ADMIN.email, 'Demo-Pass-456');
      expect(after.status).toBe(200);
      expect(await paymentsGet('/hospital/subscription', after.cookie)).toBe(200);
    } finally {
      // Put the seeded password back even when a check above fails, so the other tests start from the same state.
      const current = await login(ADMIN.email, 'Demo-Pass-456');
      if (current.status === 200) {
        await fetch(`${URLS.api}/admin/profile`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: current.cookie },
          body: JSON.stringify({ currentPassword: 'Demo-Pass-456', newPassword: ADMIN.password }),
        });
      }
    }
    adminCookie = (await login(ADMIN.email, ADMIN.password)).cookie;
  });

  test('a suspended hospital locks its staff out, and reactivating it restores access', async () => {
    const owner = await login(OWNER.email, OWNER.password);
    const suspend = await fetch(`${URLS.api}/platform/hospitals/${riversideId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: owner.cookie },
      body: JSON.stringify({ status: 'suspended' }),
    });
    expect(suspend.status).toBe(200);

    expect(await poll(() => paymentsGet('/hospital/subscription', adminCookie), (s) => s === 401, 30_000)).toBe(401);
    const refused = await login(ADMIN.email, ADMIN.password);
    expect(refused.status).not.toBe(200);

    const activate = await fetch(`${URLS.api}/platform/hospitals/${riversideId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: owner.cookie },
      body: JSON.stringify({ status: 'active' }),
    });
    expect(activate.status).toBe(200);
    const admin = await poll(() => login(ADMIN.email, ADMIN.password), (r) => r.status === 200, 30_000);
    expect(admin.status).toBe(200);
    // The reactivation reaches payments through the access queue, a moment after the API applies it.
    expect(await poll(() => paymentsGet('/hospital/subscription', admin.cookie), (s) => s === 200, 30_000)).toBe(200);
    adminCookie = admin.cookie;
  });

  test('a billing change queued by payments reaches the API copy of the plan', async () => {
    const payments = pgClient(withDatabase(CORE_DB, PAYMENTS_DB));
    const core = pgClient(CORE_DB);
    await payments.connect();
    await core.connect();
    try {
      // Version 50 moves Riverside to Free. The API must apply it.
      const message = {
        id: randomUUID(), type: 'subscription.updated', hospitalId: riversideId, version: 50,
        plan: 'free', status: 'active', activate: false, eventId: 'evt_e2e_free', updatedBy: 'stripe:webhook',
      };
      await payments.query(`INSERT INTO outbox (id, destination, body) VALUES ($1, 'billing', $2::jsonb)`, [message.id, JSON.stringify(message)]);
      const planOf = async () =>
        (await core.query(`SELECT p.code FROM "Subscription" s JOIN "Plan" p ON p.id = s."planId" WHERE s."hospitalId" = $1`, [riversideId])).rows[0].code;
      expect(await poll(planOf, (code) => code === 'free')).toBe('free');

      // Version 51 moves it back to Pro, so the other tests see the seeded plan.
      const back = { ...message, id: randomUUID(), version: 51, plan: 'pro', eventId: 'evt_e2e_pro' };
      await payments.query(`INSERT INTO outbox (id, destination, body) VALUES ($1, 'billing', $2::jsonb)`, [back.id, JSON.stringify(back)]);
      expect(await poll(planOf, (code) => code === 'pro')).toBe('pro');
    } finally {
      await payments.end();
      await core.end();
    }
  });

  test('an old billing message does not overwrite a newer one', async () => {
    const payments = pgClient(withDatabase(CORE_DB, PAYMENTS_DB));
    const core = pgClient(CORE_DB);
    await payments.connect();
    await core.connect();
    try {
      const stale = {
        id: randomUUID(), type: 'subscription.updated', hospitalId: riversideId, version: 3,
        plan: 'free', status: 'canceled', activate: false, eventId: 'evt_stale', updatedBy: 'stripe:webhook',
      };
      await payments.query(`INSERT INTO outbox (id, destination, body) VALUES ($1, 'billing', $2::jsonb)`, [stale.id, JSON.stringify(stale)]);
      await new Promise((r) => setTimeout(r, 6_000));
      const row = (await core.query(`SELECT p.code, s."syncedVersion"::text AS v FROM "Subscription" s JOIN "Plan" p ON p.id = s."planId" WHERE s."hospitalId" = $1`, [riversideId])).rows[0];
      expect(row.code).toBe('pro');
      expect(Number(row.v)).toBeGreaterThanOrEqual(51);
    } finally {
      await payments.end();
      await core.end();
    }
  });

  test('an operator alert queued by payments is delivered by the notifications worker', async () => {
    const payments = pgClient(withDatabase(CORE_DB, PAYMENTS_DB));
    await payments.connect();
    const id = randomUUID();
    try {
      const message = {
        id, type: 'webhook_alert', to: 'ops@example.test',
        data: { eventId: 'evt_e2e_alert', eventType: 'invoice.paid', status: 'failed', error: 'e2e', dashboardUrl: `${URLS.admin}/platform/webhooks` },
      };
      await payments.query(`INSERT INTO outbox (id, destination, body) VALUES ($1, 'notifications', $2::jsonb)`, [id, JSON.stringify(message)]);
    } finally {
      await payments.end();
    }
    const row = await poll(() => notificationRow(id), (r) => r?.status === 'sent');
    expect(row?.status).toBe('sent');
  });

  test('a password reset requested in the API is delivered by the notifications worker', async () => {
    const res = await fetch(`${URLS.api}/auth/password/forgot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ADMIN.email }),
    });
    expect(res.status).toBe(200);

    const notif = pgClient(NOTIF_DB);
    await notif.connect();
    try {
      const sent = await poll(
        async () => (await notif.query(`SELECT status FROM "Notification" WHERE type = 'password_reset' AND "to" = $1 ORDER BY "createdAt" DESC LIMIT 1`, [ADMIN.email])).rows[0],
        (row) => row?.status === 'sent',
      );
      expect(sent?.status).toBe('sent');
    } finally {
      await notif.end();
    }
  });
});
