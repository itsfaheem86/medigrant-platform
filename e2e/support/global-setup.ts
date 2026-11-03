import { existsSync } from 'node:fs';
import path from 'node:path';
import { ensureDatabase, pgClient, readEnvFile, REPO, run, start, stopAll, URLS, waitForHttp, waitForLog, withDatabase } from './stack';

const CORE = path.join(REPO, 'apps/services/core');
const PAYMENTS = path.join(REPO, 'apps/services/payments');
const NOTIFICATIONS = path.join(REPO, 'apps/services/notifications');
const JAR = path.join(PAYMENTS, 'target/payments-0.0.1-SNAPSHOT.jar');

const CORE_ENV = readEnvFile(path.join(CORE, '.env'));
const NOTIF_ENV = readEnvFile(path.join(NOTIFICATIONS, '.env'));

const CORE_DB = withDatabase(CORE_ENV.DATABASE_URL, 'medigrant_e2e');
const CORE_APP_DB = withDatabase(CORE_ENV.DATABASE_APP_URL, 'medigrant_e2e');
const PAYMENTS_DB = 'medigrant_payments_e2e';
const NOTIF_DB = withDatabase(NOTIF_ENV.DATABASE_URL, 'medigrant_notifications_e2e');

const ELASTICMQ = URLS.sqs;

export default async function globalSetup(): Promise<void> {
  stopAll();
  // A dev server left running would answer the tests instead of the e2e one, so refuse to start over it.
  for (const port of [3001, 3003, 4000, 4555, 5173]) {
    const busy = await fetch(`http://localhost:${port}/`, { signal: AbortSignal.timeout(1500) }).then(() => true, () => false);
    if (busy) throw new Error(`Port ${port} is already in use. Stop the development servers before the e2e run.`);
  }

  // 1. Databases. Each service gets its own, as in production.
  await ensureDatabase('medigrant_e2e', null);
  await ensureDatabase(PAYMENTS_DB, 'medigrant_payments');
  await ensureDatabase('medigrant_notifications_e2e', 'medigrant_notifications');

  // 2. The API: migrate and reseed. The seed resets the tables, which is what the e2e data expects.
  run('core-migrate', 'npx prisma migrate deploy', CORE, { DATABASE_URL: CORE_DB, DATABASE_APP_URL: CORE_APP_DB });
  run('core-seed', 'npx tsx prisma/seed.ts', CORE, { DATABASE_URL: CORE_DB, DATABASE_APP_URL: CORE_APP_DB });

  // 3. The notifications worker's own database.
  run('notif-migrate', 'npx prisma migrate deploy', NOTIFICATIONS, { DATABASE_URL: NOTIF_DB });

  // 4. Payments is a jar. Build it once if it is missing.
  if (!existsSync(JAR)) run('payments-build', './mvnw -q -DskipTests package', PAYMENTS, {});

  const queues = {
    NOTIFICATIONS_QUEUE_URL: `${ELASTICMQ}/000000000000/medigrant-e2e-notifications`,
    BILLING_QUEUE_URL: `${ELASTICMQ}/000000000000/medigrant-e2e-billing`,
    ACCESS_QUEUE_URL: `${ELASTICMQ}/000000000000/medigrant-e2e-access`,
  };
  const jwtSecret = CORE_ENV.JWT_SECRET;

  // 5. Start every service. Payments runs without a Stripe key, so nothing can reach Stripe.
  start('fake-model', 'node apps/services/core/test/support/fake-anthropic.cjs', REPO, {});
  start(
    'payments',
    `java -jar "${JAR}"`,
    PAYMENTS,
    {
      PORT: '3003',
      PAYMENTS_DB_URL: `jdbc:postgresql://localhost:5432/${PAYMENTS_DB}`,
      PAYMENTS_DB_USER: 'medigrant_payments',
      PAYMENTS_DB_PASSWORD: 'medigrant_payments_dev',
      STRIPE_SECRET_KEY: '',
      STRIPE_WEBHOOK_SECRET: 'whsec_e2e',
      STRIPE_PRO_PRICE_ID: 'price_e2e',
      PRO_PRICE_CENTS: '2900',
      JWT_SECRET: jwtSecret,
      CORS_ORIGINS: URLS.admin,
      APP_PUBLIC_URL: URLS.admin,
      OPS_ALERT_EMAIL: 'ops@example.test',
      SQS_ENDPOINT: ELASTICMQ,
      SQS_REGION: 'ap-southeast-2',
      ...queues,
    },
  );
  await waitForHttp(`${URLS.payments}/actuator/health`);

  start('api', 'npx nest start', CORE, {
    DATABASE_URL: CORE_DB,
    DATABASE_APP_URL: CORE_APP_DB,
    ANTHROPIC_BASE_URL: URLS.fakeModel,
    ANTHROPIC_API_KEY: 'anything',
    EMBEDDINGS_ENABLED: 'false',
    // The tests sign in many times in a row. The sign-in rate limit is for real traffic, not for this run.
    RATE_LIMIT_DISABLED: 'true',
    PAYMENTS_URL: URLS.payments,
    SQS_ENDPOINT: ELASTICMQ,
    ...queues,
  });
  await waitForHttp(`${URLS.api}/health`);

  start('notifications', 'npx nest start', NOTIFICATIONS, {
    DATABASE_URL: NOTIF_DB,
    EMAIL_TRANSPORT: 'log',
    SQS_ENDPOINT: ELASTICMQ,
    NOTIFICATIONS_QUEUE_URL: queues.NOTIFICATIONS_QUEUE_URL,
    SQS_QUEUE_URL: queues.NOTIFICATIONS_QUEUE_URL,
  });
  await waitForLog('notifications', /Notifications worker started/);

  start('admin', 'pnpm --filter @medigrant/admin exec vite --host 0.0.0.0 --port 5173 --strictPort', REPO, { VITE_PAYMENTS_URL: `${URLS.payments}/api/payments` });
  await waitForHttp(URLS.admin);

  start('patient', 'pnpm --filter @medigrant/patient exec next dev --port 4000 -H 0.0.0.0', REPO, { NEXT_PUBLIC_API_URL: URLS.api, NEXT_PUBLIC_PAYMENTS_URL: `${URLS.payments}/api/payments` });
  await waitForHttp(URLS.patient, 300_000);

  // 6. Records the tests depend on. Riverside is a Pro hospital in both the API and the payments service, with paid invoices.
  await seedBilling();
}

async function seedBilling(): Promise<void> {
  const core = pgClient(CORE_DB);
  const payments = pgClient(withDatabase(CORE_DB, PAYMENTS_DB));
  await core.connect();
  await payments.connect();
  try {
    // Start every run from a clean payments database. The seed gives hospitals new ids each run, so rows left from an
    // earlier run would belong to hospitals that no longer exist, and fixed invoice ids would collide with them.
    await payments.query('TRUNCATE outbox, webhook_events, payment_history, payments, subscription_history, subscriptions, staff_access, hospital_status RESTART IDENTITY CASCADE');
    const hospital = await core.query(`SELECT id FROM "Hospital" WHERE slug = 'riverside-medical'`);
    const riverside = hospital.rows[0].id as string;
    const pro = await core.query(`SELECT id FROM "Plan" WHERE code = 'pro'`);
    await core.query(`UPDATE "Subscription" SET "planId" = $1, status = 'active' WHERE "hospitalId" = $2`, [pro.rows[0].id, riverside]);

    await payments.query(
      `INSERT INTO subscriptions (hospital_id, plan, status, admin_email, version)
       VALUES ($1, 'pro', 'active', 'admin@riverside.test', 1) ON CONFLICT (hospital_id) DO NOTHING`,
      [riverside],
    );
    for (const [i, day] of [[1, '2026-10-31'], [2, '2026-10-31'], [3, '2026-11-01']] as const) {
      await payments.query(
        `INSERT INTO payments (stripe_invoice_id, hospital_id, amount_cents, currency, status, paid_at, version, created_at)
         VALUES ($1, $2, 3400, 'aud', 'paid', $3, 1, $3) ON CONFLICT DO NOTHING`,
        [`in_e2e_${i}`, riverside, `${day}T10:00:00Z`],
      );
    }
  } finally {
    await core.end();
    await payments.end();
  }
}

export { CORE_DB, PAYMENTS_DB, NOTIF_DB };
