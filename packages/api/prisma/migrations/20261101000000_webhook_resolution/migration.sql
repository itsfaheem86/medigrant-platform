-- The owner can mark a review or failed webhook event as resolved, once it has been handled. The event row keeps who
-- resolved it and when, so the queue shows only what still needs a look.

ALTER TABLE "WebhookEvent" DROP CONSTRAINT "WebhookEvent_status_check";
ALTER TABLE "WebhookEvent" ADD CONSTRAINT "WebhookEvent_status_check"
  CHECK ("status" IN ('received', 'applied', 'ignored', 'failed', 'review', 'resolved'));

ALTER TABLE "WebhookEvent" ADD COLUMN "resolvedAt" TIMESTAMP(3);
ALTER TABLE "WebhookEvent" ADD COLUMN "resolvedBy" TEXT;
