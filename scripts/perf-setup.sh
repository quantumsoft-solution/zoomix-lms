#!/usr/bin/env bash
# Build the large-seed performance database (docs/13 §6): zoomix_perf = 3 academies × 5k students.
# Never touches the dev DB: every URL below is rewritten to …/zoomix_perf.
set -euo pipefail
cd "$(dirname "$0")/.."
PG=${PG_CONTAINER:-zoomix-postgres-1}
DB=zoomix_perf
envval() { grep -E "^$1=" .env | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }
APP_URL_DB=$(envval DATABASE_URL | sed -E "s#/zoomix(\?|$)#/$DB\1#")
MIG_URL_DB=$(envval MIGRATE_DATABASE_URL | sed -E "s#/zoomix(\?|$)#/$DB\1#")
[[ "$APP_URL_DB" == *"/$DB"* && "$MIG_URL_DB" == *"/$DB"* ]] || { echo "could not derive $DB URLs"; exit 1; }
if [[ "${RESET:-0}" == 1 ]]; then
  docker exec "$PG" psql -U zoomix -d postgres -qc "DROP DATABASE IF EXISTS $DB WITH (FORCE)" >/dev/null
fi
if ! docker exec "$PG" psql -U zoomix -d postgres -tAc "select 1 from pg_database where datname='$DB'" | grep -q 1; then
  docker exec "$PG" psql -U zoomix -d postgres -qc "CREATE DATABASE $DB OWNER zoomix" -c "GRANT CONNECT ON DATABASE $DB TO zoomix_app" >/dev/null
fi
echo "▶ migrate $DB"
DATABASE_URL="$MIG_URL_DB" MIGRATE_DATABASE_URL="$MIG_URL_DB" pnpm -s prisma migrate deploy >/dev/null
echo "▶ base seed (3 academies)"
DATABASE_URL="$APP_URL_DB" SEED_THIRD_ACADEMY=1 SEED_TOTP_FILE="${SEED_TOTP_FILE:-.demo-totp.json}" pnpm -s tsx prisma/seed.ts
echo "▶ large seed"
DATABASE_URL="$APP_URL_DB" pnpm -s tsx prisma/seed-large.ts
docker exec "$PG" psql -U zoomix -d "$DB" -qc "ANALYZE" >/dev/null
docker exec "$PG" psql -U zoomix -d "$DB" -tAc "select 'students=' || count(*) from \"StudentProfile\"" 
echo "✓ $DB ready — run the app with DATABASE_URL=$(echo "$APP_URL_DB" | sed -E 's#://([^:]+):[^@]+@#://\1:***@#')"
