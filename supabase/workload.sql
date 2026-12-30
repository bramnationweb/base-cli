-- Runs the app's most frequent query 300 times, for different orgs, so that it
-- shows up in the project's query statistics. Needs psql, because of \gexec.

\o /dev/null
select format(
  'select id, name, created_at from public.events '
  'where org_id = %s order by created_at desc limit 50',
  n % 100 + 1
)
from generate_series(1, 300) n
\gexec
