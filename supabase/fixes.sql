-- Repairs the three problems that seed.sql creates.

begin;

-- 1. Members can read their own org's events, and nobody else can.
alter table public.events enable row level security;
revoke select on public.events from anon;
create policy "Members read their org's events" on public.events
  for select to authenticated
  using (org_id = (select private.current_org_id()));

-- 2 and 3. One index covers the foreign key and the frequent query: it finds an
-- org's events and returns them newest first, without sorting.
--
-- On a busy table, use "create index concurrently" so writes aren't blocked. It
-- can't run inside a transaction, so this small demo doesn't use it.
create index events_org_id_created_at_idx
  on public.events (org_id, created_at desc);

commit;
