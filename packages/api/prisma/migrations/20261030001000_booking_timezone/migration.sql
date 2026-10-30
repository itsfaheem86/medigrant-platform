-- Each booking keeps the timezone it was made in. Existing bookings take their hospital's current timezone.
-- Hand-written, not from prisma migrate dev: Booking has a partial unique index that Prisma cannot describe.
ALTER TABLE "Booking" ADD COLUMN "timezone" TEXT;

UPDATE "Booking" b
SET "timezone" = h."timezone"
FROM "Doctor" d
JOIN "Hospital" h ON h.id = d."hospitalId"
WHERE d.id = b."doctorId";

ALTER TABLE "Booking" ALTER COLUMN "timezone" SET NOT NULL;
