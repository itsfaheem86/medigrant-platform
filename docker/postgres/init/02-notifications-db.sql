-- Separate database for the notifications service. It shares no tables with the API, so it has its own role.
-- Created from template0 so the database does not depend on the OS collation version.
CREATE ROLE medigrant_notifications LOGIN PASSWORD 'medigrant_notifications_dev';
CREATE DATABASE medigrant_notifications OWNER medigrant_notifications TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C';
