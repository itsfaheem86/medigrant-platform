-- Each staff member can choose the timezone they see times in. Empty means the hospital's timezone.
ALTER TABLE "Staff" ADD COLUMN "timezone" TEXT;
