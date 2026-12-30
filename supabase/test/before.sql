-- After seed.sql: exactly the three deliberate problems, and no others.
select test.equals('only events has RLS off', test.tables_without_rls(), 'events');
select test.equals('only events.org_id has no index',
  test.unindexed_foreign_keys(), 'events_org_id_fkey');
select test.equals('the frequent query scans the table',
  (test.frequent_query_plan() like '%Seq Scan%')::text, 'true');

set role anon;
select test.equals('anyone can read every event',
  (select count(*) from public.events)::text, '50000');
select test.equals('nobody can write through the API',
  has_table_privilege('public.events', 'insert, update, delete, truncate')::text,
  'false');
reset role;
