-- Public doctor slug, used in patient URLs instead of the internal id.
-- Existing doctors get a slug from their display name plus a short part of their id, so it is unique.
ALTER TABLE "Doctor" ADD COLUMN "slug" TEXT;

UPDATE "Doctor" d
SET "slug" = trim(both '-' from regexp_replace(lower(d."displayName"), '[^a-z0-9]+', '-', 'g'))
  || '-' || right(d.id, 4);

ALTER TABLE "Doctor" ALTER COLUMN "slug" SET NOT NULL;
ALTER TABLE "Doctor" ADD CONSTRAINT "Doctor_slug_key" UNIQUE ("slug");

-- Slug availability across all hospitals. Doctors are tenant rows, so a normal query only sees one hospital.
-- SECURITY DEFINER returns a single boolean and nothing else.
CREATE OR REPLACE FUNCTION doctor_slug_taken(p_slug text, p_exclude_id text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM "Doctor" d WHERE d.slug = p_slug AND d.id <> coalesce(p_exclude_id, '')
  )
$$;

-- Confirmation details for one booking. No patient name, email, phone or reason is returned.
CREATE OR REPLACE FUNCTION booking_confirmation(p_booking_id text)
RETURNS TABLE (
  id text,
  status "BookingStatus",
  "startUtc" timestamptz,
  "endUtc" timestamptz,
  "doctorName" text,
  "doctorSlug" text,
  "hospitalName" text,
  "hospitalAddress" text,
  "hospitalTimezone" text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT b.id, b.status, b."startUtc", b."endUtc", d."displayName", d.slug, h.name, h.address, h.timezone
  FROM "Booking" b
  JOIN "Doctor" d ON d.id = b."doctorId"
  JOIN "Hospital" h ON h.id = b."hospitalId"
  WHERE b.id = p_booking_id AND h.status = 'active'
$$;

GRANT EXECUTE ON FUNCTION doctor_slug_taken(text, text) TO medigrant_app;
GRANT EXECUTE ON FUNCTION booking_confirmation(text) TO medigrant_app;
