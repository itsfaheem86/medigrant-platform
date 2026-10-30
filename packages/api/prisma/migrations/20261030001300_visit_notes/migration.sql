-- Doctor's visit notes and attachments. Both are tenant tables: each row carries hospitalId, and row-level security
-- lets a staff request see only its own hospital's rows. Owner sees all. Patients read notes through the owner context,
-- after checking the booking belongs to the signed-in patient, the same way their bookings are read.

CREATE TABLE "VisitNote" (
  "id" TEXT NOT NULL,
  "hospitalId" TEXT NOT NULL,
  "bookingId" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "VisitNote_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "VisitNote_bookingId_key" ON "VisitNote"("bookingId");

ALTER TABLE "VisitNote" ADD CONSTRAINT "VisitNote_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VisitNote" ADD CONSTRAINT "VisitNote_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "VisitAttachment" (
  "id" TEXT NOT NULL,
  "hospitalId" TEXT NOT NULL,
  "noteId" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "filename" TEXT NOT NULL,
  "contentType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VisitAttachment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "VisitAttachment_storageKey_key" ON "VisitAttachment"("storageKey");

ALTER TABLE "VisitAttachment" ADD CONSTRAINT "VisitAttachment_hospitalId_fkey" FOREIGN KEY ("hospitalId") REFERENCES "Hospital"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VisitAttachment" ADD CONSTRAINT "VisitAttachment_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "VisitNote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row-level security, the same shape as the other tenant tables.
ALTER TABLE "VisitNote" ENABLE ROW LEVEL SECURITY;
CREATE POLICY visit_note_tenant ON "VisitNote" FOR ALL
  USING (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()))
  WITH CHECK (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()));

ALTER TABLE "VisitAttachment" ENABLE ROW LEVEL SECURITY;
CREATE POLICY visit_attachment_tenant ON "VisitAttachment" FOR ALL
  USING (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()))
  WITH CHECK (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()));
