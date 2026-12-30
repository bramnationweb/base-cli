-- Demo database: a small SaaS app with three deliberate problems, all on
-- public.events:
--
--   1. Row level security is off, so the public API key can read every row.
--   2. The foreign key org_id has no index.
--   3. The app's most frequent query therefore reads the whole table.
--
-- The other tables are set up properly. fixes.sql repairs all three.
--
-- Run this only in an empty project made for it. All data is made up. If any of
-- these tables already exists, it stops and changes nothing.

begin;

create table public.orgs (
  id bigint primary key,
  name text not null,
  created_at timestamptz not null
);

-- In a real app, id would reference auth.users. It doesn't here, so that the
-- demo needs no real accounts.
create table public.users (
  id uuid primary key,
  org_id bigint not null references public.orgs (id),
  email text not null unique,
  created_at timestamptz not null
);
create index users_org_id_idx on public.users (org_id);

create table public.subscriptions (
  id bigint primary key,
  org_id bigint not null unique references public.orgs (id),
  plan text not null check (plan in ('free', 'pro', 'team')),
  status text not null check (status in ('active', 'past_due', 'canceled')),
  renews_at timestamptz not null
);

create table public.events (
  id bigint generated always as identity primary key,
  org_id bigint not null references public.orgs (id), -- problem 2: no index
  user_id uuid not null references public.users (id),
  name text not null,
  properties jsonb not null,
  created_at timestamptz not null
);
create index events_user_id_idx on public.events (user_id);

insert into public.orgs
select n, 'Demo Org ' || n, now() - interval '1 year' + n * interval '1 day'
from generate_series(1, 100) n;

insert into public.users
select
  md5('user ' || n)::uuid,
  (n - 1) % 100 + 1,
  'user' || n || '@example.com',
  now() - interval '200 days' + n * interval '2 hours'
from generate_series(1, 2000) n;

insert into public.subscriptions
select
  n,
  n,
  (array['free', 'pro', 'team'])[n % 3 + 1],
  (array['active', 'active', 'active', 'past_due', 'canceled'])[n % 5 + 1],
  now() + n % 30 * interval '1 day'
from generate_series(1, 100) n;

-- 50,000 events over the last 60 days: enough for a full scan to stand out.
insert into public.events (org_id, user_id, name, properties, created_at)
select
  (n - 1) % 100 + 1,
  md5('user ' || (n - 1) % 2000 + 1)::uuid,
  (array['page_view', 'sign_in', 'export', 'invite_sent'])[n % 4 + 1],
  jsonb_build_object('path', '/page/' || n % 50, 'duration_ms', n % 900),
  now() - interval '60 days' * (50000 - n) / 50000
from generate_series(1, 50000) n;

-- Finds the signed-in user's org. It runs as its owner, because a policy on
-- users that reads users would call itself. The private schema keeps it out of
-- the public API.
create schema private;
create function private.current_org_id() returns bigint
language sql stable security definer set search_path = ''
as $$ select org_id from public.users where id = auth.uid() $$;

revoke all on function private.current_org_id() from public;
grant usage on schema private to authenticated;
grant execute on function private.current_org_id() to authenticated;

-- Read-only through the API, so nobody can change the demo with a public key.
revoke all on public.orgs, public.users, public.subscriptions, public.events
  from anon, authenticated;
grant select on public.orgs, public.users, public.subscriptions, public.events
  to authenticated;
grant select on public.events to anon; -- problem 1, with RLS left off

alter table public.orgs enable row level security;
alter table public.users enable row level security;
alter table public.subscriptions enable row level security;

-- The inner select makes Postgres look up the org once, not once per row.
create policy "Members read their org" on public.orgs
  for select to authenticated
  using (id = (select private.current_org_id()));
create policy "Members read their colleagues" on public.users
  for select to authenticated
  using (org_id = (select private.current_org_id()));
create policy "Members read their subscription" on public.subscriptions
  for select to authenticated
  using (org_id = (select private.current_org_id()));

commit;

analyze public.orgs, public.users, public.subscriptions, public.events;
