# Disaster recovery runbook (docs/14 §4, §7) — Phase 6 final

**Targets:** RPO ≤ 15 min · RTO ≤ 2 h. **Scope:** loss of the production database region, the app region, or
both; tenant-level data loss is in `BACKUP-RESTORE.md` §Per-tenant restore.

## Roles
- **Incident lead** (platform admin on call): owns the timeline, decides failover, communicates.
- **Operator**: runs the steps below and records each timestamp in the incident doc.

## 0. Declare (T+0)
1. Confirm the outage: `GET /zoomix-lms/api/health/ready` failing from 2 regions for ≥ 5 min, or the provider status page.
2. Schedule a **read-only maintenance window** from the platform console if the app is still up (stops writes that would be lost).
3. Post on the status page / notify academy admins (template in `INCIDENT.md`).

## 1. Database (Neon) region loss — restore (target ≤ 60 min)
1. Create a new Neon project in the **secondary region** (e.g. `eu-central-1` if primary is `us-east-1`).
2. Restore the latest **daily encrypted dump** from the region-B bucket:
   ```bash
   aws s3 cp s3://zoomix-backups-regionB/daily/zoomix-<date>.dump.age .
   age -d -i ~/.zoomix-lms-secrets/backup.key zoomix-<date>.dump.age > zoomix.dump
   pg_restore --no-owner --role=<owner> -j 4 -d "$NEW_MIGRATE_URL" zoomix.dump
   ```
   If PITR history is available in a surviving region, branch at T-1 min instead (smaller RPO).
3. Create the roles exactly as in production: owner + `zoomix_app` **NOSUPERUSER NOBYPASSRLS**; grant membership as in `ops/DEPLOY.md`.
4. `DATABASE_URL=… MIGRATE_DATABASE_URL=… pnpm db:deploy` (no-op if current), then `SELECT zmx_apply_tenancy();`.
5. Verify isolation before opening traffic:
   `DATABASE_URL=<app url> MIGRATE_DATABASE_URL=<owner url> pnpm ops:tenant-isolation` → must print **PASS**.

## 2. App region loss
Vercel: change the project's function region (`vercel.json` → `regions`) to the region next to the new DB and
redeploy (`vercel deploy --prod`). Static assets are on the global edge and unaffected.

## 3. Cut over (target ≤ 15 min)
1. Update `DATABASE_URL` / `MIGRATE_DATABASE_URL` (Production scope) in Vercel → redeploy.
2. Smoke: `/api/health/ready` 200, log in as one demo role per area, open a dashboard, record a test payment on the
   demo academy and void it (audit trail shows both).
3. End the maintenance window; post "resolved" with the data-loss window (RPO actually achieved).

## 4. Afterwards
- Restore drill entry in `ops/restore-tests.log`, post-mortem within 5 working days (`INCIDENT.md`).
- Rotate any credential that was handled outside the secret store during recovery.

## Drill evidence (local, production-like data: 3 academies × 5k students)
`pnpm ops:dr-drill` = backup → restore into a scratch DB → serve the production build → health + login → per-tenant
wipe and restore (see `ops/restore-tests.log`):
- 2026-11-29: **PASS**. RTO 20 s (backup 3 s, restore 10 s, serve 7 s). Per-tenant restore of `demo2` (69 tables, 75,558 rows) took 51 s, with counts verified in-transaction.
- Provider-level drill (Neon PITR branch + Vercel preview pointed at it) still needs to run on staging. Pending approval (see PROGRESS Phase 6).
