-- Access changes for the payments service: a staff member's sessions are revoked, or a hospital's status changes. Written
-- in the same transaction as the change, and published to the access queue by AccessRelay. Only the owner context reads
-- or changes the rows. Any context may add one, because the change that causes it has already passed its own checks.

CREATE TABLE "AccessOutbox" (
    "id" TEXT NOT NULL,
    "body" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "AccessOutbox_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AccessOutbox_status_nextAttemptAt_idx" ON "AccessOutbox"("status", "nextAttemptAt");

ALTER TABLE "AccessOutbox" ENABLE ROW LEVEL SECURITY;

CREATE POLICY access_outbox_owner ON "AccessOutbox" FOR ALL
  USING (app_role() = 'owner')
  WITH CHECK (app_role() = 'owner');

CREATE POLICY access_outbox_insert ON "AccessOutbox" FOR INSERT
  WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE ON "AccessOutbox" TO medigrant_app;
