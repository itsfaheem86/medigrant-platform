-- Email outbox. A row is written in the same transaction as the change that causes the email, so a rolled-back
-- change sends nothing. The relay in the API publishes pending rows to SQS and marks them sent.

CREATE TABLE "EmailOutbox" (
    "id" TEXT NOT NULL,
    "hospitalId" TEXT,
    "type" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "data" JSONB,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "EmailOutbox_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EmailOutbox_status_nextAttemptAt_idx" ON "EmailOutbox"("status", "nextAttemptAt");

-- Row-level security. The owner context (the relay, and owner-level flows) reads and changes everything. Any tenant
-- context may add a row for its own hospital, and nothing else. Staff and patients never read the outbox.
ALTER TABLE "EmailOutbox" ENABLE ROW LEVEL SECURITY;

CREATE POLICY email_outbox_owner ON "EmailOutbox" FOR ALL
  USING (app_role() = 'owner')
  WITH CHECK (app_role() = 'owner');

CREATE POLICY email_outbox_tenant_insert ON "EmailOutbox" FOR INSERT
  WITH CHECK ("hospitalId" IS NOT NULL AND "hospitalId" = app_hospital_id());

GRANT SELECT, INSERT, UPDATE ON "EmailOutbox" TO medigrant_app;
