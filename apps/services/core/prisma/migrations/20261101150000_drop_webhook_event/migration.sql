-- The Stripe event log now lives in the payments service (its webhook_events table). The old rows were copied there by
-- scripts/backfill-billing.js before this migration ran. Dropping the table also drops its policy and indexes.
DROP TABLE "WebhookEvent";
