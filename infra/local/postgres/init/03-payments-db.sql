-- Init script 3 of 3. Runs once, the first time the Postgres volume is created (see docker-compose.yml).
-- Creates the payments databases and their role. Development values only.

-- Separate database for the payments service, with its own role. Its billing state is not shared with the API's tables.
-- A second database holds the test data, so the test suite can clear tables without touching development data.
-- Same encoding and collation settings as the notifications database (see 02-notifications-db.sql).
CREATE ROLE clinq_payments LOGIN PASSWORD 'clinq_payments_dev';
CREATE DATABASE clinq_payments OWNER clinq_payments TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C';
CREATE DATABASE clinq_payments_test OWNER clinq_payments TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C';
