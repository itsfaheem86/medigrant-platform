-- Row-level security for multi-hospital isolation.
--
-- The API sets two transaction-local settings before every query:
--   app.role         owner | staff | public | registration | booking
--   app.hospital_id the hospital the request is acting for (staff, registration, booking)
--
-- The app connects as medigrant_app, which owns no tables and lacks BYPASSRLS,
-- so these policies apply. Migrations and seeds run as the table owner, which bypasses RLS.

CREATE OR REPLACE FUNCTION app_role() RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT coalesce(nullif(current_setting('app.role', true), ''), 'public')
$$;

CREATE OR REPLACE FUNCTION app_hospital_id() RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.hospital_id', true), '')
$$;

-- Public slot lookup. Returns busy time ranges only, never patient data.
-- SECURITY DEFINER lets it read Booking without giving public any Booking access.
CREATE OR REPLACE FUNCTION doctor_busy_intervals(p_doctor_id text, p_from timestamptz, p_to timestamptz)
RETURNS TABLE ("startUtc" timestamptz, "endUtc" timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT b."startUtc", b."endUtc"
  FROM "Booking" b
  JOIN "Hospital" h ON h.id = b."hospitalId"
  WHERE b."doctorId" = p_doctor_id
    AND b.status <> 'cancelled'
    AND h.status = 'active'
    AND b."startUtc" < p_to
    AND b."endUtc" > p_from
$$;

-- Login lookup by exact email. Staff is otherwise invisible outside its hospital,
-- so this is the only path that reads a password hash before a context is set.
CREATE OR REPLACE FUNCTION staff_login_lookup(p_email text)
RETURNS TABLE (id text, "hospitalId" text, role "StaffRole", name text, "passwordHash" text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id, s."hospitalId", s.role, s.name, s."passwordHash"
  FROM "Staff" s
  WHERE s.email = p_email
$$;

-- Global catalogs
ALTER TABLE "Plan" ENABLE ROW LEVEL SECURITY;
CREATE POLICY plan_read ON "Plan" FOR SELECT USING (true);
CREATE POLICY plan_owner_write ON "Plan" FOR ALL
  USING (app_role() = 'owner') WITH CHECK (app_role() = 'owner');

ALTER TABLE "Specialty" ENABLE ROW LEVEL SECURITY;
CREATE POLICY specialty_read ON "Specialty" FOR SELECT USING (true);
CREATE POLICY specialty_owner_write ON "Specialty" FOR ALL
  USING (app_role() = 'owner') WITH CHECK (app_role() = 'owner');

-- Hospital is the tenant itself
ALTER TABLE "Hospital" ENABLE ROW LEVEL SECURITY;
CREATE POLICY hospital_owner ON "Hospital" FOR ALL
  USING (app_role() = 'owner') WITH CHECK (app_role() = 'owner');
CREATE POLICY hospital_staff_read ON "Hospital" FOR SELECT
  USING (app_role() = 'staff' AND id = app_hospital_id());
CREATE POLICY hospital_staff_update ON "Hospital" FOR UPDATE
  USING (app_role() = 'staff' AND id = app_hospital_id())
  WITH CHECK (app_role() = 'staff' AND id = app_hospital_id());
CREATE POLICY hospital_public_read ON "Hospital" FOR SELECT
  USING (app_role() = 'public' AND status = 'active');
CREATE POLICY hospital_registration ON "Hospital" FOR ALL
  USING (app_role() = 'registration' AND id = app_hospital_id())
  WITH CHECK (app_role() = 'registration' AND id = app_hospital_id());

-- Staff: owner rows have hospitalId NULL and are visible only to the owner
ALTER TABLE "Staff" ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_tenant ON "Staff" FOR ALL
  USING (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()))
  WITH CHECK (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()));
CREATE POLICY staff_registration ON "Staff" FOR ALL
  USING (app_role() = 'registration' AND "hospitalId" = app_hospital_id())
  WITH CHECK (app_role() = 'registration' AND "hospitalId" = app_hospital_id());

-- Doctor: public reads doctors of active hospitals only. Public never reads Staff.
ALTER TABLE "Doctor" ENABLE ROW LEVEL SECURITY;
CREATE POLICY doctor_tenant ON "Doctor" FOR ALL
  USING (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()))
  WITH CHECK (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()));
CREATE POLICY doctor_public_read ON "Doctor" FOR SELECT
  USING (app_role() = 'public' AND EXISTS (
    SELECT 1 FROM "Hospital" h WHERE h.id = "hospitalId" AND h.status = 'active'));

ALTER TABLE "DoctorSpecialty" ENABLE ROW LEVEL SECURITY;
CREATE POLICY doctor_specialty_tenant ON "DoctorSpecialty" FOR ALL
  USING (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()))
  WITH CHECK (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()));
CREATE POLICY doctor_specialty_public_read ON "DoctorSpecialty" FOR SELECT
  USING (app_role() = 'public' AND EXISTS (
    SELECT 1 FROM "Hospital" h WHERE h.id = "hospitalId" AND h.status = 'active'));

ALTER TABLE "WorkingHours" ENABLE ROW LEVEL SECURITY;
CREATE POLICY working_hours_tenant ON "WorkingHours" FOR ALL
  USING (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()))
  WITH CHECK (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()));
CREATE POLICY working_hours_public_read ON "WorkingHours" FOR SELECT
  USING (app_role() = 'public' AND EXISTS (
    SELECT 1 FROM "Hospital" h WHERE h.id = "hospitalId" AND h.status = 'active'));

ALTER TABLE "DateOverride" ENABLE ROW LEVEL SECURITY;
CREATE POLICY date_override_tenant ON "DateOverride" FOR ALL
  USING (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()))
  WITH CHECK (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()));
CREATE POLICY date_override_public_read ON "DateOverride" FOR SELECT
  USING (app_role() = 'public' AND EXISTS (
    SELECT 1 FROM "Hospital" h WHERE h.id = "hospitalId" AND h.status = 'active'));

-- Booking: no public read. Patients write through the 'booking' context, which
-- the service sets only after resolving the doctor's hospital.
ALTER TABLE "Booking" ENABLE ROW LEVEL SECURITY;
CREATE POLICY booking_tenant ON "Booking" FOR ALL
  USING (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()))
  WITH CHECK (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()));
CREATE POLICY booking_create ON "Booking" FOR ALL
  USING (app_role() = 'booking' AND "hospitalId" = app_hospital_id())
  WITH CHECK (app_role() = 'booking' AND "hospitalId" = app_hospital_id());

-- Q&A: hospital entries for that hospital, plus platform-wide entries (hospitalId NULL)
ALTER TABLE "QaEntry" ENABLE ROW LEVEL SECURITY;
CREATE POLICY qa_tenant ON "QaEntry" FOR ALL
  USING (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()))
  WITH CHECK (app_role() = 'owner' OR (app_role() = 'staff' AND "hospitalId" = app_hospital_id()));
CREATE POLICY qa_public_read ON "QaEntry" FOR SELECT
  USING (app_role() = 'public' AND (
    "hospitalId" IS NULL
    OR EXISTS (SELECT 1 FROM "Hospital" h WHERE h.id = "hospitalId" AND h.status = 'active')));

-- Subscription: hospital staff can read their plan. Only the owner context
-- (Stripe webhook) changes it, and registration creates the first one.
ALTER TABLE "Subscription" ENABLE ROW LEVEL SECURITY;
CREATE POLICY subscription_owner ON "Subscription" FOR ALL
  USING (app_role() = 'owner') WITH CHECK (app_role() = 'owner');
CREATE POLICY subscription_staff_read ON "Subscription" FOR SELECT
  USING (app_role() = 'staff' AND "hospitalId" = app_hospital_id());
CREATE POLICY subscription_registration ON "Subscription" FOR INSERT
  WITH CHECK (app_role() = 'registration' AND "hospitalId" = app_hospital_id());

-- Grants for the application role
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO medigrant_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO medigrant_app;
GRANT EXECUTE ON FUNCTION doctor_busy_intervals(text, timestamptz, timestamptz) TO medigrant_app;
GRANT EXECUTE ON FUNCTION staff_login_lookup(text) TO medigrant_app;
