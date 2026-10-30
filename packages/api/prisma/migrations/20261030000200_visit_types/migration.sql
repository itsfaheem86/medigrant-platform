-- In-person and video visits. A doctor offers one or both. A video booking has a room, and the patient asks to
-- join. The doctor accepts once, and after that the patient can join again at any time (for example after a drop).
CREATE TYPE "VisitType" AS ENUM ('in_person', 'video');

ALTER TABLE "Doctor" ADD COLUMN "offersInPerson" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Doctor" ADD COLUMN "offersVideo" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Booking" ADD COLUMN "visitType" "VisitType" NOT NULL DEFAULT 'in_person';
ALTER TABLE "Booking" ADD COLUMN "videoRoom" TEXT;
ALTER TABLE "Booking" ADD COLUMN "videoRequestedAt" TIMESTAMP(3);
ALTER TABLE "Booking" ADD COLUMN "videoAcceptedAt" TIMESTAMP(3);
