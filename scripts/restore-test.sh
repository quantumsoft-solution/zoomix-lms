#!/usr/bin/env bash
# Backup/restore test (docs/14 §4): dump the dev DB → restore into the scratch DB `zoomix_restore`
# (never the source) → verify migrations, RLS and row counts per table. Logs to ops/restore-tests.log.
set -euo pipefail
cd "$(dirname "$0")/.."
PG=${PG_CONTAINER:-zoomix-postgres-1}
SRC=${SRC_DB:-zoomix}
DST=zoomix_restore
[[ "$DST" == "$SRC" ]] && { echo "refusing: target equals source"; exit 1; }
TS=$(date -u +%Y-%m-%dT%H:%M:%SZ)
echo "▶ dump $SRC"
docker exec "$PG" pg_dump -U zoomix -Fc -d "$SRC" -f /tmp/zoomix.dump
echo "▶ restore into scratch DB $DST"
docker exec "$PG" psql -U zoomix -d postgres -qc "DROP DATABASE IF EXISTS $DST WITH (FORCE)" -c "CREATE DATABASE $DST OWNER zoomix" >/dev/null
docker exec "$PG" pg_restore -U zoomix -d "$DST" --no-owner --role=zoomix /tmp/zoomix.dump
docker exec "$PG" psql -U zoomix -d "$DST" -qc "GRANT CONNECT ON DATABASE $DST TO zoomix_app" >/dev/null
q() { docker exec "$PG" psql -U zoomix -tAc "$2" -d "$1"; }
MIG_SRC=$(q "$SRC" 'select count(*) from _prisma_migrations where finished_at is not null')
MIG_DST=$(q "$DST" 'select count(*) from _prisma_migrations where finished_at is not null')
RLS_DST=$(q "$DST" "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relrowsecurity and c.relforcerowsecurity")
COUNTS_Q="select string_agg(t || '=' || n, ',' order by t) from (select relname t, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I', relname), false, true, '')))[1]::text::int n from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname='public' and c.relkind='r') x"
C_SRC=$(q "$SRC" "$COUNTS_Q"); C_DST=$(q "$DST" "$COUNTS_Q")
RESULT=PASS
[[ "$MIG_SRC" == "$MIG_DST" ]] || RESULT=FAIL
[[ "$C_SRC" == "$C_DST" ]] || RESULT=FAIL
[[ "$RLS_DST" -gt 50 ]] || RESULT=FAIL
echo "$TS restore-test $RESULT migrations=$MIG_DST rls_tables=$RLS_DST tables_match=$([[ "$C_SRC" == "$C_DST" ]] && echo yes || echo no)" | tee -a ops/restore-tests.log
[[ $RESULT == PASS ]]
