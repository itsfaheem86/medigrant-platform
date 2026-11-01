-- A Stripe event that would give a hospital a second live subscription is marked 'review' and left for a person to decide.
-- The existing link is kept, and nothing is cancelled automatically, because the customer has already been charged.

ALTER TABLE "WebhookEvent" DROP CONSTRAINT "WebhookEvent_status_check";
ALTER TABLE "WebhookEvent" ADD CONSTRAINT "WebhookEvent_status_check"
  CHECK ("status" IN ('received', 'applied', 'ignored', 'failed', 'review'));
