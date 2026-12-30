# Demo database

A small SaaS app (orgs, users, subscriptions and 50,000 events) with three
deliberate problems, for trying Dreambase on a real Supabase project. They are
the same three that the mock server reports.

| Problem on `public.events` | Fix |
| --- | --- |
| Row level security is off, so the public API key can read every row | Turn it on, and let members read only their own org |
| The foreign key `org_id` has no index | Add an index on `org_id, created_at` |
| So the most frequent query reads the whole table | The same index |

All data is made up. The API can only read it, so nobody can change the demo with
the public key.

## Use it

> Use an empty Supabase project made for this. `seed.sql` exposes a table on
> purpose.

1. Run [`seed.sql`](seed.sql) in the project's SQL editor.
2. Run [`workload.sql`](workload.sql), which repeats the frequent query so it
   appears in the query statistics. This one needs `psql`:

   ```sh
   psql "$SUPABASE_DB_URL" -f supabase/workload.sql
   ```

3. Look at the project's health.
4. Run [`fixes.sql`](fixes.sql), then the workload again, and compare.

`SUPABASE_DB_URL` is the connection string from the project's Connect button. It
contains a password, so don't commit it.

## Test it

```sh
supabase/test/run.sh
```

This starts a temporary Postgres server, checks that the seed has these three
problems and no others of the same kind, applies the fixes, and checks that
members still see their own data and strangers see nothing. It needs Postgres 16
or later installed, and doesn't touch any existing database.

## What is known so far

- [Splinter](https://github.com/supabase/splinter), the rules behind Supabase's
  advisors, reports the missing security and the missing index before the fixes,
  and neither after.
- On a laptop, the frequent query went from about 1.7 ms and 834 pages read to
  0.02 ms and 51 pages.
- It has not been run on Supabase or checked by Dreambase. At this size the query
  is wasteful but still quick, so Dreambase may not report it as slow.
