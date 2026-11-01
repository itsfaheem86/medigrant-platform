-- Payments live in the payments service now. Its database holds every payment and the Stripe ids, and the parity was checked
-- before this ran. The audit history in the audit schema is kept; only the live tables and their columns go.
DROP TABLE "Payment";

ALTER TABLE "Subscription"
  DROP COLUMN "stripeCustomerId",
  DROP COLUMN "stripeSubscriptionId",
  DROP COLUMN "currentPeriodEnd",
  DROP COLUMN "cancelAtPeriodEnd";
