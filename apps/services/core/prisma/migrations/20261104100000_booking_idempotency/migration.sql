-- Idempotency for patient bookings. The booking form sends an Idempotency-Key header. A repeat with the same key returns the
-- booking the first request made, instead of failing with "just booked". The column is nullable, so existing rows, staff
-- bookings and chat bookings are unaffected, and old API pods keep working while the new ones roll out.
ALTER TABLE "Booking" ADD COLUMN "idempotencyKey" TEXT;

-- Unique per hospital, and only where a key was sent. Hand-written: Prisma cannot declare a partial index.
CREATE UNIQUE INDEX "Booking_hospitalId_idempotencyKey_key" ON "Booking" ("hospitalId", "idempotencyKey")
  WHERE "idempotencyKey" IS NOT NULL;
