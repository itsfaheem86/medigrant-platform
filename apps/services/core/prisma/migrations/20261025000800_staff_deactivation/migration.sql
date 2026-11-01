-- Deactivating a person keeps their history. Staff cannot sign in, and a deactivated doctor is hidden from patients.
ALTER TABLE "Staff" ADD COLUMN "deactivatedAt" TIMESTAMP(3);
ALTER TABLE "Doctor" ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;

-- The login lookup returns the deactivation time, so sign-in can refuse a deactivated account.
-- The return type changes, so the old function is dropped first.
DROP FUNCTION IF EXISTS staff_login_lookup(text);
CREATE FUNCTION staff_login_lookup(p_email text)
RETURNS TABLE (id text, "hospitalId" text, role "StaffRole", name text, "passwordHash" text, "deactivatedAt" timestamp(3))
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id, s."hospitalId", s.role, s.name, s."passwordHash", s."deactivatedAt"
  FROM "Staff" s
  WHERE s.email = p_email
$$;
GRANT EXECUTE ON FUNCTION staff_login_lookup(text) TO medigrant_app;
