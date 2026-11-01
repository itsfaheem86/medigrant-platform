-- Separate database for the payments service, with its own role. Its billing state is not shared with the API's tables.
-- A second database holds the test data, so the test suite can clear tables without touching development data.
CREATE ROLE medigrant_payments LOGIN PASSWORD 'medigrant_payments_dev';
CREATE DATABASE medigrant_payments OWNER medigrant_payments TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C';
CREATE DATABASE medigrant_payments_test OWNER medigrant_payments TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C';
