-- Password reset. Only a SHA-256 hash of the reset token is stored, and the token works once.
-- passwordChangedAt lets the guard end sessions that were started before the last password change.
ALTER TABLE "Staff" ADD COLUMN "passwordResetTokenHash" TEXT;
ALTER TABLE "Staff" ADD COLUMN "passwordResetExpiresAt" TIMESTAMP(3);
ALTER TABLE "Staff" ADD COLUMN "passwordChangedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "Staff_passwordResetTokenHash_key" ON "Staff"("passwordResetTokenHash");
