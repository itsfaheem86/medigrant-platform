-- Application role. It owns no tables and does not bypass RLS, so row-level
-- security applies to every query the API runs. Migrations and seeds use the
-- `medigrant` superuser from docker-compose.
CREATE ROLE medigrant_app LOGIN PASSWORD 'medigrant_app_dev' NOBYPASSRLS;
GRANT CONNECT ON DATABASE medigrant TO medigrant_app;
GRANT USAGE ON SCHEMA public TO medigrant_app;
