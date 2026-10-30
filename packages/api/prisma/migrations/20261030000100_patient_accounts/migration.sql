-- Patient accounts. Patients are not tied to a hospital, so this table is not a tenant table. Only the owner
-- context can read or write it. The patient API uses that context and always filters by the signed-in patient.
CREATE TABLE "Patient" (
  "id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "phone" TEXT,
  "passwordHash" TEXT NOT NULL,
  "passwordResetTokenHash" TEXT,
  "passwordResetExpiresAt" TIMESTAMP(3),
  "passwordChangedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Patient_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Patient_email_key" ON "Patient"("email");
CREATE UNIQUE INDEX "Patient_passwordResetTokenHash_key" ON "Patient"("passwordResetTokenHash");

ALTER TABLE "Patient" ENABLE ROW LEVEL SECURITY;
CREATE POLICY patient_owner ON "Patient" FOR ALL
  USING (app_role() = 'owner') WITH CHECK (app_role() = 'owner');

-- A booking can belong to a signed-in patient. Guest bookings keep patientId NULL.
ALTER TABLE "Booking" ADD COLUMN "patientId" TEXT;
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_patientId_fkey"
  FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Booking_patientId_idx" ON "Booking"("patientId");
