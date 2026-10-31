-- Payment history. Replaces PaymentAudit, which was never deployed and only held test rows.
--
-- 1. Payment: one row per Stripe invoice, with its current status.
-- 2. WebhookEvent: every Stripe event received, its outcome, and its payload, for debugging.
-- 3. audit schema: append-only history of every change to Subscription and Payment, written by triggers. Each history
--    row records the operation, the time, the Stripe event ID (eventId), who made the change (updatedBy), and the
--    full row as JSON. The app role can read and insert history, never update or delete it.

DROP TABLE IF EXISTS "PaymentAudit";

-- Who changed a subscription, and which Stripe event caused it. The trigger below fills these in on every write.
ALTER TABLE "Subscription" ADD COLUMN "eventId" TEXT;
ALTER TABLE "Subscription" ADD COLUMN "updatedBy" TEXT NOT NULL DEFAULT 'system';

-- Payment: one row per Stripe invoice.
CREATE TABLE "Payment" (
  "id" TEXT NOT NULL,
  "hospitalId" TEXT NOT NULL,
  "subscriptionId" TEXT NOT NULL,
  "stripeInvoiceId" TEXT NOT NULL,
  "stripePaymentIntentId" TEXT,
  "amountCents" INTEGER NOT NULL,
  "currency" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "paidAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "eventId" TEXT,
  "updatedBy" TEXT NOT NULL DEFAULT 'system',
  CONSTRAINT "Payment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Payment_status_check" CHECK ("status" IN ('paid', 'failed', 'refunded'))
);

CREATE UNIQUE INDEX "Payment_stripeInvoiceId_key" ON "Payment"("stripeInvoiceId");
CREATE INDEX "Payment_hospitalId_createdAt_idx" ON "Payment"("hospitalId", "createdAt");

ALTER TABLE "Payment" ADD CONSTRAINT "Payment_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Staff see their own hospital's payments. Only the owner writes them, through the webhook.
ALTER TABLE "Payment" ENABLE ROW LEVEL SECURITY;

CREATE POLICY payment_read ON "Payment" FOR SELECT
  USING (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()));

CREATE POLICY payment_owner_write ON "Payment" FOR ALL
  USING (app_role() = 'owner') WITH CHECK (app_role() = 'owner');

-- WebhookEvent: one row per Stripe event ID. Its status shows whether it was applied, ignored, or failed, and retries update it.
CREATE TABLE "WebhookEvent" (
  "id" TEXT NOT NULL,
  "stripeEventId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "error" TEXT,
  "payload" JSONB NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMP(3),
  CONSTRAINT "WebhookEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WebhookEvent_status_check" CHECK ("status" IN ('received', 'applied', 'ignored', 'failed'))
);

CREATE UNIQUE INDEX "WebhookEvent_stripeEventId_key" ON "WebhookEvent"("stripeEventId");
CREATE INDEX "WebhookEvent_status_idx" ON "WebhookEvent"("status");

-- Webhook events span every hospital, so only the owner can read them.
ALTER TABLE "WebhookEvent" ENABLE ROW LEVEL SECURITY;

CREATE POLICY webhook_event_owner ON "WebhookEvent" FOR ALL
  USING (app_role() = 'owner') WITH CHECK (app_role() = 'owner');

-- History schema. Each history table keeps the full row as JSON, so it doesn't need a column list for every table.
CREATE SCHEMA IF NOT EXISTS audit;

CREATE TABLE audit.subscription_history (
  "historyId" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  "hospitalId" TEXT,
  "operation" TEXT NOT NULL,
  "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "eventId" TEXT,
  "updatedBy" TEXT NOT NULL,
  "row" JSONB NOT NULL,
  CONSTRAINT "subscription_history_pkey" PRIMARY KEY ("historyId")
);

CREATE TABLE audit.payment_history (
  "historyId" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  "hospitalId" TEXT,
  "operation" TEXT NOT NULL,
  "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "eventId" TEXT,
  "updatedBy" TEXT NOT NULL,
  "row" JSONB NOT NULL,
  CONSTRAINT "payment_history_pkey" PRIMARY KEY ("historyId")
);

CREATE INDEX "subscription_history_hospitalId_changedAt_idx" ON audit.subscription_history("hospitalId", "changedAt");
CREATE INDEX "payment_history_hospitalId_changedAt_idx" ON audit.payment_history("hospitalId", "changedAt");

-- The triggers run as whoever makes the change. The eventId and updatedBy come from the transaction (set in the code
-- that writes the change). Without them, updatedBy falls back to 'system'.
CREATE OR REPLACE FUNCTION audit.record_subscription_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO audit.subscription_history ("hospitalId", "operation", "eventId", "updatedBy", "row")
    VALUES (OLD."hospitalId", TG_OP, OLD."eventId", OLD."updatedBy", to_jsonb(OLD));
    RETURN OLD;
  END IF;

  NEW."eventId" := NULLIF(current_setting('app.event_id', true), '');
  NEW."updatedBy" := COALESCE(NULLIF(current_setting('app.updated_by', true), ''), 'system');

  INSERT INTO audit.subscription_history ("hospitalId", "operation", "eventId", "updatedBy", "row")
  VALUES (NEW."hospitalId", TG_OP, NEW."eventId", NEW."updatedBy", to_jsonb(NEW));
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION audit.record_payment_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO audit.payment_history ("hospitalId", "operation", "eventId", "updatedBy", "row")
    VALUES (OLD."hospitalId", TG_OP, OLD."eventId", OLD."updatedBy", to_jsonb(OLD));
    RETURN OLD;
  END IF;

  NEW."updatedAt" := CURRENT_TIMESTAMP;
  NEW."eventId" := NULLIF(current_setting('app.event_id', true), '');
  NEW."updatedBy" := COALESCE(NULLIF(current_setting('app.updated_by', true), ''), 'system');

  INSERT INTO audit.payment_history ("hospitalId", "operation", "eventId", "updatedBy", "row")
  VALUES (NEW."hospitalId", TG_OP, NEW."eventId", NEW."updatedBy", to_jsonb(NEW));
  RETURN NEW;
END;
$$;

CREATE TRIGGER subscription_history_trig BEFORE INSERT OR UPDATE OR DELETE ON "Subscription"
  FOR EACH ROW EXECUTE FUNCTION audit.record_subscription_change();

CREATE TRIGGER payment_history_trig BEFORE INSERT OR UPDATE OR DELETE ON "Payment"
  FOR EACH ROW EXECUTE FUNCTION audit.record_payment_change();

-- Privileges. The app role can read and insert history, and nothing else. Default privileges granted it more, so revoke first.
REVOKE ALL ON SCHEMA audit FROM PUBLIC;
GRANT USAGE ON SCHEMA audit TO medigrant_app;

REVOKE ALL ON audit.subscription_history FROM medigrant_app;
REVOKE ALL ON audit.payment_history FROM medigrant_app;
GRANT SELECT, INSERT ON audit.subscription_history TO medigrant_app;
GRANT SELECT, INSERT ON audit.payment_history TO medigrant_app;

-- Row-level security, the same hospital rule as the other tenant tables.
ALTER TABLE audit.subscription_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY subscription_history_read ON audit.subscription_history FOR SELECT
  USING (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()));
CREATE POLICY subscription_history_insert ON audit.subscription_history FOR INSERT
  WITH CHECK (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()));

ALTER TABLE audit.payment_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY payment_history_read ON audit.payment_history FOR SELECT
  USING (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()));
CREATE POLICY payment_history_insert ON audit.payment_history FOR INSERT
  WITH CHECK (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()));
