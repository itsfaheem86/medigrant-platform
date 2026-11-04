-- Init script 2 of 3. Runs once, the first time the Postgres volume is created (see docker-compose.yml).
-- Creates the notifications database and its role. Development values only.

-- Separate database for the notifications service. It shares no tables with the API, so it has its own role.
-- Created from template0 so the database does not depend on the OS collation version.
-- C collation and UTF8 keep sorting and encoding the same on every machine.
CREATE ROLE medigrant_notifications LOGIN PASSWORD 'medigrant_notifications_dev';
CREATE DATABASE medigrant_notifications OWNER medigrant_notifications TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C';
