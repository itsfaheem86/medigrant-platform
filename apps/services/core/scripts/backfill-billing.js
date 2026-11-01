// One-time copy of billing records from the API database into the payments database.
//
// Run it once, before the payments service receives its first live Stripe event. Hospitals that already have a
// subscription or payment in the API database are then known to the payments service, so their later Stripe events
// are applied and not ignored. Running it again is safe: rows that already exist are left as they are.
//
//   API_DATABASE_URL=postgresql://...medigrant  PAYMENTS_DATABASE_URL=postgresql://...medigrant_payments \
//     node scripts/backfill-billing.js
//
// Use the superuser (or owner) URL for the API database, which can read every row. The payments URL must belong to the
// payments service's role.

const { Client } = require('pg');

async function main() {
  const apiUrl = process.env.API_DATABASE_URL;
  const paymentsUrl = process.env.PAYMENTS_DATABASE_URL;
  if (!apiUrl || !paymentsUrl) {
    console.error('Set API_DATABASE_URL and PAYMENTS_DATABASE_URL.');
    process.exit(1);
  }

  const api = new Client({ connectionString: apiUrl });
  const payments = new Client({ connectionString: paymentsUrl });
  await api.connect();
  await payments.connect();
  try {
    const subscriptions = await api.query(`
      SELECT s."hospitalId", p.code AS plan, s.status, s."stripeCustomerId", s."stripeSubscriptionId",
             s."currentPeriodEnd" AT TIME ZONE 'UTC' AS "currentPeriodEnd", s."cancelAtPeriodEnd"
      FROM "Subscription" s JOIN "Plan" p ON p.id = s."planId"`);

    let subscriptionsCopied = 0;
    for (const row of subscriptions.rows) {
      // ON CONFLICT with no target covers every unique key, so a row that already exists is skipped.
      const result = await payments.query(
        `INSERT INTO subscriptions (hospital_id, plan, status, stripe_customer_id, stripe_subscription_id,
                                    current_period_end, cancel_at_period_end, version)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 1)
         ON CONFLICT DO NOTHING`,
        [row.hospitalId, row.plan, row.status, row.stripeCustomerId, row.stripeSubscriptionId,
          row.currentPeriodEnd, row.cancelAtPeriodEnd],
      );
      subscriptionsCopied += result.rowCount;
    }

    const payments_ = await api.query(`
      SELECT "stripeInvoiceId", "hospitalId", "stripePaymentIntentId", "amountCents", currency, status,
             "paidAt" AT TIME ZONE 'UTC' AS "paidAt", "eventId", "updatedBy",
             "createdAt" AT TIME ZONE 'UTC' AS "createdAt"
      FROM "Payment"`);

    let paymentsCopied = 0;
    for (const row of payments_.rows) {
      const result = await payments.query(
        `INSERT INTO payments (stripe_invoice_id, hospital_id, stripe_payment_intent_id, amount_cents, currency, status,
                               paid_at, version, event_id, updated_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 1, $8, $9, $10)
         ON CONFLICT DO NOTHING`,
        [row.stripeInvoiceId, row.hospitalId, row.stripePaymentIntentId, row.amountCents, row.currency, row.status,
          row.paidAt, row.eventId, row.updatedBy, row.createdAt],
      );
      paymentsCopied += result.rowCount;
    }

    // The old webhook log. Its rows are kept in the payments service's webhook_events table, so nothing is lost when
    // the API's table is dropped. Timestamps are read as UTC for the same reason as above.
    const events = await api.query(`
      SELECT "stripeEventId", "eventType", status, attempts, error, payload,
             "receivedAt" AT TIME ZONE 'UTC' AS "receivedAt",
             "processedAt" AT TIME ZONE 'UTC' AS "processedAt",
             "resolvedAt" AT TIME ZONE 'UTC' AS "resolvedAt", "resolvedBy"
      FROM "WebhookEvent"`);

    let eventsCopied = 0;
    for (const row of events.rows) {
      const result = await payments.query(
        `INSERT INTO webhook_events (stripe_event_id, event_type, status, attempts, error, payload,
                                     received_at, processed_at, resolved_at, resolved_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT DO NOTHING`,
        [row.stripeEventId, row.eventType, row.status, row.attempts, row.error, JSON.stringify(row.payload),
          row.receivedAt, row.processedAt, row.resolvedAt, row.resolvedBy],
      );
      eventsCopied += result.rowCount;
    }

    console.log(`Subscriptions: ${subscriptions.rowCount} read, ${subscriptionsCopied} copied.`);
    console.log(`Payments: ${payments_.rowCount} read, ${paymentsCopied} copied.`);
    console.log(`Webhook events: ${events.rowCount} read, ${eventsCopied} copied.`);
  } finally {
    await api.end();
    await payments.end();
  }
}

main().catch((err) => {
  console.error(`Backfill failed: ${err.message}`);
  process.exit(1);
});
