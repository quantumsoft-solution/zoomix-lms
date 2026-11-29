# Backup & restore runbook (docs/14 §4) — draft (Phase 0)

## Targets
RPO ≤ 15 min · RTO ≤ 2 h · 30-day retention · encrypted · second region.

## Production setup
1. Managed Postgres with **PITR / WAL archiving** enabled, or self-hosted `wal-g` pushing WAL every 60 s to
   object storage in region B.
2. Daily full backup job, run as the owner role:
   ```bash
   pg_dump -Fc "$MIGRATE_DATABASE_URL" | age -r "$BACKUP_AGE_RECIPIENT" > zoomix-$(date -u +%F).dump.age
   aws s3 cp zoomix-*.dump.age s3://zoomix-backups-regionB/daily/ --storage-class STANDARD_IA
   ```
   Lifecycle rule: expire after 30 days.
3. Monthly automated restore test → `ops/restore-tests.log` + platform console.

## Local restore test (every phase)
`pnpm ops:restore-test`:
- dumps the dev DB;
- restores into the scratch DB `zoomix_restore` (never the source);
- checks the migration count, forced RLS on all tenant tables, and that every table's row count matches.

## Full restore (disaster)
1. Provision a new Postgres. Create the roles `zoomix` (owner) and `zoomix_app` (NOSUPERUSER NOBYPASSRLS).
2. PITR to the target timestamp, **or** `age -d … | pg_restore -d $NEW --no-owner --role=zoomix`.
3. Run `prisma migrate deploy` (no-op if up to date), then `SELECT zmx_apply_tenancy();` to re-assert RLS and grants.
4. Point `DATABASE_URL` / `MIGRATE_DATABASE_URL` at the new DB, then roll the app and check `/api/health/ready`.

## Per-tenant restore
1. Restore the full backup into a scratch DB.
2. Export that academy's rows: `COPY (SELECT * FROM "<T>" WHERE "academyId" = $ID)` for each table that has
   `academyId`, in FK order.
3. In production, under the tenant context, delete the academy's current rows (or a time window) and
   import the exported rows.
4. Audit the operation in `PlatformAuditLog` with a reason.
