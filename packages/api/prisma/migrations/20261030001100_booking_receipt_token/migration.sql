-- Each booking gets a secret receipt token. Existing bookings get one too, so their receipts can be fetched as well.
-- Hand-written, not from prisma migrate dev: Booking has a partial unique index that Prisma cannot describe.
ALTER TABLE "Booking" ADD COLUMN "receiptToken" TEXT;

UPDATE "Booking"
SET "receiptToken" = md5(random()::text || clock_timestamp()::text || id) || md5(random()::text || id);

ALTER TABLE "Booking" ALTER COLUMN "receiptToken" SET NOT NULL;

CREATE UNIQUE INDEX "Booking_receiptToken_key" ON "Booking"("receiptToken");
