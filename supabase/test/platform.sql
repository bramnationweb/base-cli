-- The parts of a Supabase project that the demo uses, for plain Postgres.
create role anon nologin;
create role authenticated nologin;
create schema auth;
grant usage on schema auth to anon, authenticated;
create function auth.uid() returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
-- Supabase gives its API roles full access to new tables by default.
alter default privileges in schema public
  grant all on tables to anon, authenticated;
