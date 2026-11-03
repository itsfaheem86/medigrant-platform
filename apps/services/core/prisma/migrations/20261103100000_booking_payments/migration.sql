-- Paid bookings. Doctors have a consultation fee, and a booking records its price and how it is paid. The money itself
-- (Stripe ids, the platform's fee) lives in the payments service; this is the copy the booking flow and the receipt need.

-- A card booking holds its slot while the patient pays. The hold counts as busy time, because doctor_busy_intervals and
-- the active-slot index both treat every status except 'cancelled' as taken.
ALTER TYPE "BookingStatus" ADD VALUE 'pending_payment';

CREATE TYPE "PaymentMethod" AS ENUM ('none', 'card', 'cash');
-- not_required: no fee. pending: waiting for a card payment. due: to be paid at the hospital. expired: the card hold ran
-- out. refund_due: paid after the hold ran out and the slot was taken, so the payment must be returned.
CREATE TYPE "PaymentStatus" AS ENUM ('not_required', 'pending', 'paid', 'due', 'expired', 'refund_due', 'refunded');

ALTER TABLE "Doctor" ADD COLUMN "feeCents" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Doctor" ADD CONSTRAINT "Doctor_feeCents_check" CHECK ("feeCents" >= 0);

-- currency: ISO code, lower case, as Stripe uses it. cardPaymentsEnabled is a copy from the payments service: true once the
-- hospital's Stripe account can take card payments. cardPaymentsVersion skips copies that arrive out of order.
ALTER TABLE "Hospital" ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'usd';
ALTER TABLE "Hospital" ADD COLUMN "cardPaymentsEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Hospital" ADD COLUMN "cardPaymentsVersion" BIGINT NOT NULL DEFAULT 0;

-- The price is copied from the doctor at booking time, so a later fee change does not alter an agreed booking.
ALTER TABLE "Booking" ADD COLUMN "priceCents" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Booking" ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'usd';
ALTER TABLE "Booking" ADD COLUMN "paymentMethod" "PaymentMethod" NOT NULL DEFAULT 'none';
ALTER TABLE "Booking" ADD COLUMN "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'not_required';
ALTER TABLE "Booking" ADD COLUMN "paidAt" TIMESTAMP(3);
ALTER TABLE "Booking" ADD COLUMN "holdExpiresAt" TIMESTAMP(3);
-- The patient's timezone at booking time. A card booking's confirmation email is written when the payment arrives, later
-- and outside the patient's request, so the zone is kept for it.
ALTER TABLE "Booking" ADD COLUMN "patientTimezone" TEXT;

CREATE INDEX "Booking_holdExpiresAt_idx" ON "Booking" ("holdExpiresAt");
