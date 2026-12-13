-- New tables, views, sequences and functions are no longer open to the public key (anon) or a signed-in browser
-- (authenticated) by default (DECISIONS D159). Supabase grants them everything a migration creates in public, and
-- Postgres lets anyone run a new function, so until now each migration had to revoke by hand and access.test.sql
-- caught a missed one. Now a new object is closed until a migration grants it on purpose. Existing grants don't change.

-- What Supabase grants on objects the migrations (run as postgres) create in public
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;

-- Postgres' own default: anyone may run a new function. This one can't be limited to a schema.
alter default privileges for role postgres revoke execute on functions from public;
