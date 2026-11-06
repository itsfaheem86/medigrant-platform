-- Init script 1 of 3. Runs once, the first time the Postgres volume is created (see docker-compose.yml).
-- Creates the application role that the API connects as.

-- Application role. It owns no tables and does not bypass RLS, so row-level
-- security applies to every query the API runs. Migrations and seeds use the
-- `medigrant` superuser from docker-compose.
-- The password is a development value. The real one lives in Secrets Manager (see docs/deployment-guide.md).
CREATE ROLE medigrant_app LOGIN PASSWORD 'medigrant_app_dev' NOBYPASSRLS;
-- Lets the role connect to the medigrant database and use the public schema. It gets no table rights here; migrations grant those.
GRANT CONNECT ON DATABASE medigrant TO medigrant_app;
GRANT USAGE ON SCHEMA public TO medigrant_app;
