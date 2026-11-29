# 14 — Reliability Standard

**Targets:**
- **99.9 %** monthly availability (≈ 43 min of downtime per month).
- **RPO ≤ 15 min** (worst-case data loss).
- **RTO ≤ 2 h** (time to recover after a full outage).

## 1. Data integrity
- **Transactions.** Every multi-step write runs in one `db.$transaction` with the audit entry inside:
  - registration wizard (student + enrollment + fee plan + installments + first payment + receipt);
  - payment (payment + allocations + installment status + receipt number);
  - void, approvals (state change + grade entries + notifications outbox), transfers.
- **Idempotency keys** on:
  - payment record, attendance save, assignment/exam/final-project submission;
  - Excel imports, registration wizard submit.
  - The client sends `Idempotency-Key` (a UUID made when the form opens). The server stores
    `(academyId, key) → result` in `IdempotencyKey` for 24 h.
  - A repeat returns the stored result, so a double-click or retry never creates a second receipt.
- **Optimistic concurrency.** A `version Int` column on `GradeEntry`, `Attendance`, `Setting`, `FeePlan`
  and `Group`. Updates use `where: { id, version }` and `version: { increment: 1 }`. A mismatch → 409
  "changed by someone else", and the UI shows the current value and lets the user re-apply.
- **Gapless sequences** (receipts, certificates, student codes) use row locks (`SELECT … FOR UPDATE`)
  inside the transaction. They're covered by a concurrency test.
- **Outbox for side effects.**
  - Inside the transaction we insert `OutboxEvent` rows (notifications, emails, SMS).
  - A job relays them after commit.
  - A provider failure can never roll back a payment or attendance save.

## 2. Jobs (pg-boss)
- Every job has a **retry limit (5) with exponential backoff** (`retryBackoff: true`, `retryDelay: 30`) and
  `expireInSeconds`.
- **Dead-letter queue** `dlq.<job>`; the Admin/Platform console lists DLQ items with "retry".
- **Idempotent handlers:** each job has a natural key (e.g. `reminder:{installmentId}:{kind}`) and uses
  `singletonKey`. Handlers check "already done" state before acting.
- **Tenant context:** the payload carries `academyId`; the handler runs inside `withTenant(academyId, …)`.
- **Alerts** when queue depth is above 1,000 or the oldest job is older than 10 min, or on any DLQ growth.

## 3. Graceful degradation
- **SMS/email down:** messages stay in the outbox with retries. The core action succeeds and the UI says
  "notification queued".
- **Storage down:** uploads fail with a clear retryable error. Attendance, payments and grades are
  unaffected. Receipts render without the cached PDF.
- **Attendance offline tolerance:**
  - Marks are kept in a local queue (IndexedDB) with a per-session idempotency key.
  - They auto-retry with backoff, showing a sync status chip ("Saved / Saving… / Offline — n pending").
  - There's no silent data loss: the queue survives a reload.
- External calls (SMS, email, storage, HIBP) all have **timeouts** (2–10 s) and a **circuit breaker**
  (`src/server/reliability/breaker.ts`: opens after 5 failures in 60 s, half-open after 30 s).

## 4. Backups & restore
- **Continuous WAL archiving / PITR** (managed Postgres or `wal-g`) → RPO ≤ 15 min.
- **Daily encrypted full backup** (`pg_dump -Fc | age`) to object storage in **another region**, with 30-day retention.
- **Automated monthly restore test:**
  - A job restores the latest backup into a scratch DB and runs `prisma migrate status` plus row-count
    sanity checks.
  - The result is logged to `ops/restore-tests.log` and to the platform console.
- **Per-tenant restore:**
  - Restore the full backup to a scratch DB.
  - Export one academy's rows with `ops/scripts/tenant-extract.sh` (every table has `academyId`).
  - Merge them back.
  - Documented in `ops/BACKUP-RESTORE.md`.
- Every phase re-runs `pnpm ops:restore-test` locally (dump → restore into `zoomix_restore` → migrate
  status → counts).

## 5. Deploys
- Environments: dev → **staging (identical to production)** → production.
- Pipeline: CI (lint, typecheck, unit, authz, tenancy, e2e, security scans) → staging deploy → smoke tests
  → production.
- **Zero downtime:** rolling deploy, with expand/contract migrations (docs/13 §2). `migrate deploy` runs
  before the new code takes traffic.
- **One-command rollback** (`ops/ROLLBACK.md`): redeploy the previous image tag. Migrations are
  backward-compatible, so no down-migrations are needed.
- **Feature flags** (`FeatureFlag` per academy + global) for risky features.

## 6. Observability
- `/api/health/live` (process up) and `/api/health/ready` (DB, storage, queue; each with a timeout and a
  JSON status).
- Uptime monitoring hits `/api/health/ready` every minute from 2 regions.
- **Error tracking:** Sentry SDK behind an `ErrorReporter` interface, with PII scrubbed (no bodies, cookies
  or auth headers). It includes `requestId` and `academyId`.
- **Metrics:** latency histogram per route, error rate, queue depth, DB pool usage. Logged as structured
  JSON (pino) and scraped into a dashboard.
- Alerts go to the on-call channel: error rate > 2 % for 5 min, p95 > 1 s, readiness failing, DLQ growth,
  backup failure.

## 7. Runbooks (`ops/`)
`DEPLOY.md`, `ROLLBACK.md`, `BACKUP-RESTORE.md`, `INCIDENT.md`, `DR.md` (full region loss: restore from the
other region's backup + WAL, DNS switch, RTO walkthrough).

## 8. Maintenance
- A `MaintenanceWindow` (platform-wide or per academy) shows an in-app banner 48 h before.
- During the window, a read-only mode flag rejects writes with a friendly page.
- A static status page is hosted separately from the app.

## 9. RELIABILITY GATE (every phase)
1. [ ] Multi-step writes are transactional; risky writes are idempotent.
2. [ ] New jobs have retries + DLQ + idempotent handlers.
3. [ ] External-call failures degrade gracefully (tested by simulating provider failure).
4. [ ] Health checks and error tracking cover the new parts.
5. [ ] Backup/restore still works with the new schema (restore test passes).
