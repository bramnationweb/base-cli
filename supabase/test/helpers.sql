create schema test;
grant usage on schema test to anon, authenticated;

create function test.tables_without_rls() returns text language sql
as $$
  select coalesce(string_agg(relname, ', ' order by relname), 'none')
  from pg_class
  where relnamespace = 'public'::regnamespace
    and relkind = 'r' and not relrowsecurity
$$;

-- Foreign keys whose column isn't the first column of any index.
create function test.unindexed_foreign_keys() returns text language sql
as $$
  select coalesce(string_agg(conname, ', ' order by conname), 'none')
  from pg_constraint c
  where contype = 'f' and connamespace = 'public'::regnamespace
    and not exists (
      select from pg_index i
      where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1]
    )
$$;

create function test.frequent_query_plan() returns text language plpgsql
as $$
declare plan json;
begin
  execute 'explain (format json)
    select id, name, created_at from public.events
    where org_id = 7 order by created_at desc limit 50' into plan;
  return plan::text;
end $$;

create function test.equals(what text, actual text, expected text)
returns void language plpgsql
as $$
begin
  if actual is distinct from expected then
    raise exception '%: expected %, got %', what, expected, actual;
  end if;
  raise notice 'ok: %', what;
end $$;
