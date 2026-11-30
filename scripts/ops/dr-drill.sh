#!/usr/bin/env bash
# DR drill (docs/14 §4, Phase 6): full restore of the production-like DB within RTO + per-tenant restore.
#   1. backup:   pg_dump -Fc of the source (default zoomix_perf — 3 academies × 5k students)
#   2. restore:  into a fresh scratch DB zoomix_drill (never the source), re-assert tenancy (zmx_apply_tenancy)
#   3. serve:    boot the production build against the restored DB → /api/health/ready 200 + /ar/login 200
#   4. tenant:   wipe one academy in the drill DB (simulated loss) and restore it from the backup DB, verify counts
# RTO target 2 h (docs/14). Results → ops/restore-tests.log
set -euo pipefail
cd "$(dirname "$0")/../.."
PG=${PG_CONTAINER:-zoomix-postgres-1}
SRC=${SRC_DB:-zoomix_perf}
DST=zoomix_drill
PORT=${DRILL_PORT:-3400}
SLUG=${DRILL_TENANT:-demo2}
[[ "$DST" == "$SRC" ]] && { echo "refusing: target equals source"; exit 1; }
envval() { grep -E "^$1=" .env | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }
rewrite() { echo "$1" | sed -E "s#/zoomix(\?|$)#/$2\1#"; }
APP_DST=$(rewrite "$(envval DATABASE_URL)" $DST); MIG_DST=$(rewrite "$(envval MIGRATE_DATABASE_URL)" $DST); MIG_SRC=$(rewrite "$(envval MIGRATE_DATABASE_URL)" $SRC)
now() { python3 -c 'import time; print(time.time())'; }
T0=$(now)
echo "▶ 1/4 backup $SRC"
docker exec "$PG" pg_dump -U zoomix -Fc -d "$SRC" -f /tmp/drill.dump
SIZE=$(docker exec "$PG" sh -c 'du -h /tmp/drill.dump | cut -f1')
T1=$(now)
echo "▶ 2/4 restore into $DST"
docker exec "$PG" psql -U zoomix -d postgres -qc "DROP DATABASE IF EXISTS $DST WITH (FORCE)" -c "CREATE DATABASE $DST OWNER zoomix" >/dev/null
docker exec "$PG" pg_restore -U zoomix -d "$DST" --no-owner --role=zoomix -j 4 /tmp/drill.dump
docker exec "$PG" psql -U zoomix -d "$DST" -qc "GRANT CONNECT ON DATABASE $DST TO zoomix_app" -c "SELECT zmx_apply_tenancy()" -c "ANALYZE" >/dev/null
DATABASE_URL="$MIG_DST" MIGRATE_DATABASE_URL="$MIG_DST" pnpm -s prisma migrate status >/dev/null && MIG_OK=yes || MIG_OK=no
T2=$(now)
echo "▶ 3/4 serve the restored DB on :$PORT"
DATABASE_URL="$APP_DST" nohup pnpm -s start -p "$PORT" > /tmp/zoomix-drill-server.log 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null || true' EXIT
READY=no
for _ in $(seq 1 60); do
  if curl -sf -H "host: zoomix.localhost:$PORT" "http://localhost:$PORT/api/health/ready" >/dev/null; then READY=yes; break; fi
  sleep 1
done
LOGIN=$(curl -s -o /dev/null -w '%{http_code}' -H "host: zoomix.localhost:$PORT" "http://localhost:$PORT/ar/login")
T3=$(now)
kill $SRV 2>/dev/null || true
echo "▶ 4/4 per-tenant restore ($SLUG): wipe in $DST, restore from $SRC"
TENANT_OK=yes
npx tsx scripts/ops/tenant-restore.ts --from "$MIG_SRC" --to "$MIG_DST" --academy "$SLUG" --wipe-target-drill || TENANT_OK=no
T4=$(now)
RTO=$(python3 -c "print(round($T3-$T0))")
RESULT=PASS
[[ $MIG_OK == yes && $READY == yes && $LOGIN == 200 && $TENANT_OK == yes ]] || RESULT=FAIL
LINE="$(date -u +%Y-%m-%dT%H:%M:%SZ) dr-drill $RESULT source=$SRC dump=$SIZE backup_s=$(python3 -c "print(round($T1-$T0))") restore_s=$(python3 -c "print(round($T2-$T1))") serve_s=$(python3 -c "print(round($T3-$T2))") rto_s=$RTO (target 7200) migrations_ok=$MIG_OK ready=$READY login=$LOGIN tenant_restore=$TENANT_OK tenant_s=$(python3 -c "print(round($T4-$T3))")"
echo "$LINE" | tee -a ops/restore-tests.log
[[ $RESULT == PASS ]]
