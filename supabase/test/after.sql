-- After fixes.sql: no problems left, and members can still see their data.
select test.equals('RLS is on everywhere', test.tables_without_rls(), 'none');
select test.equals('every foreign key has an index',
  test.unindexed_foreign_keys(), 'none');
select test.equals('the frequent query uses the new index, without sorting',
  (test.frequent_query_plan() like '%events_org_id_created_at_idx%'
    and test.frequent_query_plan() not like '%Sort%')::text, 'true');
select test.equals('the public key can read no table',
  (select bool_or(has_table_privilege('anon', oid, 'select'))
   from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r')::text,
  'false');

select set_config('request.jwt.claim.sub', md5('user 7')::uuid::text, false);
set role authenticated;
select test.equals('a member sees only their own org''s events',
  (select count(*) || ' from org ' || string_agg(distinct org_id::text, ',')
   from public.events), '500 from org 7');
select test.equals('a member sees only their own org''s users',
  (select count(*) from public.users)::text, '20');
select set_config('request.jwt.claim.sub', gen_random_uuid()::text, false);
select test.equals('a stranger sees nothing',
  ((select count(*) from public.events) + (select count(*) from public.orgs)
   + (select count(*) from public.users)
   + (select count(*) from public.subscriptions))::text, '0');
reset role;
