-- Billing is owned by the payments service now. The API keeps a read copy, updated from the billing events it receives.
-- syncedVersion records the payments service's version of each row, so an event that arrives late cannot overwrite a newer one.
ALTER TABLE "Subscription" ADD COLUMN "syncedVersion" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "Payment" ADD COLUMN "syncedVersion" BIGINT NOT NULL DEFAULT 0;
