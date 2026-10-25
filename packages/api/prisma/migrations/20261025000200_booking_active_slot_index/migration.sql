-- One active booking per doctor and start time. Cancelled bookings no longer block the slot.
-- Prisma cannot express partial indexes, so this is hand-written. Keep it in sync with the
-- comment on the Booking model in schema.prisma.

-- Prisma created the @@unique as a unique index, not a table constraint, so it is dropped as an index.
DROP INDEX "Booking_doctorId_startUtc_key";

CREATE UNIQUE INDEX "Booking_active_doctor_slot_key"
  ON "Booking" ("doctorId", "startUtc")
  WHERE status <> 'cancelled';
