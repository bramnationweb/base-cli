#!/bin/sh
# Tests the demo SQL in a throwaway Postgres server. Needs the Postgres server
# commands (16 or later) on the PATH, and touches no existing server or database.
set -eu
cd "$(dirname "$0")/.."

dir=$(mktemp -d)
trap 'pg_ctl -D "$dir/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT

initdb -D "$dir/data" -U postgres --auth=trust >/dev/null
# Listens on a socket in the temporary folder only, not on a network port.
pg_ctl -D "$dir/data" -l "$dir/log" -w \
  -o "-k $dir -c listen_addresses='' -c shared_preload_libraries=pg_stat_statements" \
  start >/dev/null

for file in test/platform.sql seed.sql test/helpers.sql test/before.sql \
  workload.sql fixes.sql test/after.sql; do
  echo "== $file"
  status=0
  psql -h "$dir" -U postgres -X -q -v ON_ERROR_STOP=1 -t -A -f "$file" \
    >/dev/null 2>"$dir/messages" || status=$?
  sed 's/^psql:[^ ]* NOTICE:  //' "$dir/messages"
  [ "$status" -eq 0 ] || exit "$status"
done
