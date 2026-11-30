# Backup & restore runbook (docs/14 §4) — Phase 6 final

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

## Daily encrypted cross-region dump
`.github/workflows/backup.yml` (03:30 Cairo, also manual) runs `pg_dump -Fc | age -r <recipient>` and uploads to
`BACKUP_S3_URI` in region B. It **skips until the repository secrets exist** (listed in the workflow header). The
age **private** key stays offline in the secrets store, never in GitHub. Set a 30-day lifecycle rule on the bucket.
Status: workflow ready, secrets/bucket pending (launch item).

## Current production (Neon)
- Neon keeps WAL history for point-in-time restore (PITR) within the plan's history window; a restore creates a
  **branch** at a timestamp (`neonctl branches create --parent main --name restore-<ts> --timestamp <ISO>`), so the
  live branch is never overwritten. Verify the plan's window is ≥ 7 days before launch (Phase 6: extend to 30 days
  or add the daily encrypted `pg_dump` to region B below).
- Restore drill on Neon (Phase 6 DR drill): branch at T-15 min → point a preview deployment's `DATABASE_URL` at it →
  `/api/health/ready` + log in → record the duration in `ops/restore-tests.log` (RTO ≤ 2 h).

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

## Per-tenant restore (tool: `pnpm ops:tenant-restore`)
`scripts/ops/tenant-restore.ts --from <backup owner URL> --to <target owner URL> --academy <slug>`:
- reads one academy's rows from the restored backup (every tenant table has `academyId`);
- inserts them parents-first in ONE transaction on the target, with the tenant context set (FORCE RLS applies to the owner too);
- refuses if the target already has rows for that academy; verifies counts before commit;
- logs `tenant-restore PASS/FAIL` to `ops/restore-tests.log`.
`--wipe-target-drill` (drills only, `*_drill` databases) empties the tenant first. `pnpm ops:dr-drill` runs it end to end.

### Manual steps (reference)
1. Restore the full backup into a scratch DB.
2. Export that academy's rows: `COPY (SELECT * FROM "<T>" WHERE "academyId" = $ID)` for each table that has
   `academyId`, in FK order.
3. In production, under the tenant context, delete the academy's current rows (or a time window) and
   import the exported rows.
4. Audit the operation in `PlatformAuditLog` with a reason.
