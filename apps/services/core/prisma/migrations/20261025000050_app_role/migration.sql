-- Creates the application role if it does not exist, so the RLS migration can grant to it.
-- No password here. The migrate job sets LOGIN and the password from a secret (see deploy/k8s).
-- Local Docker already creates the role with LOGIN (docker/postgres/init), so this is a no-op there.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'medigrant_app') THEN
    CREATE ROLE medigrant_app NOLOGIN NOBYPASSRLS;
  END IF;
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO medigrant_app', current_database());
  GRANT USAGE ON SCHEMA public TO medigrant_app;
END
$$;
