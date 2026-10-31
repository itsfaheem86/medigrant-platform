-- A Pro hospital can ask to cancel. Stripe keeps Pro until the period ends, so the request is stored here and synced from the webhook.

ALTER TABLE "Subscription" ADD COLUMN "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false;
