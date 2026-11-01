-- Payment audit trail: one row for every payment change (checkout started, checkout completed, subscription updated
-- or cancelled) and for every webhook attempt that failed. Each row records the plan and status before and after,
-- so the history can be replayed.
--
-- The table is append-only. The app role can read and insert rows, and it has no UPDATE or DELETE rights, so a bug
-- or a compromised request cannot rewrite history. Row-level security also limits each hospital's staff to its own rows.

CREATE TABLE "PaymentAudit" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "hospitalId" TEXT,
  "source" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "eventType" TEXT,
  "stripeEventId" TEXT,
  "stripeObjectId" TEXT,
  "planBefore" TEXT,
  "planAfter" TEXT,
  "subscriptionStatusBefore" TEXT,
  "subscriptionStatusAfter" TEXT,
  "actorStaffId" TEXT,
  "error" TEXT,
  "detail" JSONB,
  CONSTRAINT "PaymentAudit_pkey" PRIMARY KEY ("id")
);

-- A Stripe event is applied at most once. Failed attempts carry no event ID, so every retry is recorded.
CREATE UNIQUE INDEX "PaymentAudit_stripeEventId_key" ON "PaymentAudit"("stripeEventId");
CREATE INDEX "PaymentAudit_hospitalId_createdAt_idx" ON "PaymentAudit"("hospitalId", "createdAt");

ALTER TABLE "PaymentAudit" ADD CONSTRAINT "PaymentAudit_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Row-level security. Owner sees and writes everything. Staff see and write only their own hospital's rows.
ALTER TABLE "PaymentAudit" ENABLE ROW LEVEL SECURITY;

CREATE POLICY payment_audit_read ON "PaymentAudit" FOR SELECT
  USING (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()));

CREATE POLICY payment_audit_insert ON "PaymentAudit" FOR INSERT
  WITH CHECK (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()));

-- No UPDATE or DELETE policy exists, so RLS refuses both. The revoke makes the rule explicit even if a policy is added later.
REVOKE UPDATE, DELETE ON "PaymentAudit" FROM medigrant_app;
