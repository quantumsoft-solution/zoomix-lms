# 13 — Scalability Standard

**Target without a rebuild:** 200+ academies, 500k students in total, 5k concurrent users. Peak is 6–9 PM
Cairo time, when attendance, student home and payments all spike.

## 1. Architecture
- **Modular monolith.** Each module (docs/05 M1–M18) owns `src/server/services/<module>.ts` and its
  repository functions. Rules:
  - A module reads/writes **only its own tables** directly.
  - Other modules are called through their exported service functions (e.g. `payments` calls
    `enrollments.getForFeePlan()`, never `prisma.enrollment`).
  - Shared kernel: `auth`, `tenancy`, `audit`, `settings`, `db`, `jobs`, `storage`, `notifications`.
  - Checked by `scripts/check-boundaries.mjs` (each service file declares `OWNS = [...]` models; the script
    greps `db.<model>` usage outside its owner) — runs in lint.
- **Stateless app servers.** No in-memory session/state. Uploads stream to S3. Rate-limit counters and
  caches live in the DB/Redis. Any instance can serve any request, so we scale horizontally behind a load
  balancer.
- **Heavy work → jobs (pg-boss)**, never inside a request:
  - PDFs (receipts in bulk, certificates), Excel import/export;
  - notifications fan-out, KPI calculation, eligibility, reports > 5k rows.
  - The request enqueues and returns a `jobId`. The UI polls `/api/jobs/{id}` (scoped) and shows progress.
  - A single receipt PDF is the one allowed inline render (< 300 ms budget); it's cached in S3 after the
    first render.
- **Object storage + CDN** for files and `/_next/static`. App servers never proxy file bytes; they hand out
  signed URLs.

## 2. Database
- **Indexes:** every FK, and every filter/sort combination used by a list, and **all of them start with
  `academyId`** (e.g. `@@index([academyId, branchId, status])`, `@@index([academyId, groupId, date])`).
  A migration review checklist item verifies this.
- **Pagination:** keyset (cursor) pagination on `(createdAt, id)` or the sort key + `id`. Page size ≤ 100.
  `findMany` without `take` is banned on tenant tables (lint rule `no-unbounded-findmany`), except for
  explicitly bounded children (e.g. a group's sessions ≤ 200).
- **No N+1:** use `include`/`select` or batched `in` queries. In dev, `PRISMA_QUERY_LOG=1` prints a
  per-request query count; a test helper asserts the query budget for key pages (`expectQueries(≤ N)`).
- **Pooling:** PgBouncer (transaction mode) in production; Prisma `connection_limit` per instance. Tenant
  context uses `set_config(..., true)` (transaction-local), which is compatible with transaction pooling.
- **Read replica ready:** reports and exports use `dbRead` (falls back to primary when `DATABASE_REPLICA_URL`
  is unset).
- **Aggregates:** dashboards read from `DailyAcademyStats` / materialized views refreshed by jobs (every
  5 min for today, nightly for history), not from live scans.
- **Partitioning plan** (applied when a table passes about 50M rows, or year 2):
  - `AuditLog`, `Notification`: monthly range partitioning on `createdAt`.
  - `Attendance`: by `recordedAt` year.
  - Primary keys become `(id, createdAt)`. The migration is scripted in `ops/PARTITIONING.md`.
- **Migrations:** backward-compatible **expand → migrate → contract**:
  - Add nullable columns or new tables first; deploy code that writes both; backfill in a job.
  - Switch reads, then drop the old column in a later release.
  - No `ALTER` that rewrites a large table in one step.
  - `CREATE INDEX CONCURRENTLY` for big tables (in a separate migration).

## 3. Per-tenant fairness
- Rate limits are keyed by academy as well as by IP/user (docs/12 §5).
- Job concurrency is per academy: each job carries `academyId`. Workers use singleton keys / per-tenant
  queues, with a cap (default 2 concurrent heavy jobs per academy).
- Plan limits (docs/15 §6) are checked on create: students, branches, storage.

## 4. Caching
- `Cache` interface with an in-process LRU (dev) and a Redis driver (production, optional at first).
- **Key format:** `{academyId}:{role}:{scopeKey}:{resource}:{params-hash}`, where `scopeKey` is the branch,
  user or `all`. A key without `academyId` throws.
- Default TTL is 60 s for dashboards. Settings are invalidated on write.

## 5. Front-end
- Server Components by default; client components only for interactivity.
- Recharts and the exam player are dynamically imported.
- Budget: **≤ 200 KB JS (gzip) per route**, checked with `next build` output in CI (`scripts/check-bundle.mjs`).
- Images via `next/image`. Fonts self-hosted via `next/font`.

## 6. Performance budgets (with the large seed: 5k students per academy × 3 academies)
| Metric | Budget |
|---|---|
| Page TTFB p95 (server) | < 300 ms |
| Report p95 | < 1 s (or job) |
| LCP mobile 4G | < 2.5 s |
| JS per route | < 200 KB gzip |
| Attendance save at peak | < 500 ms p95 |

**Load test:** `ops/k6/peak.js` covers 5k VUs: 60% student home, 25% attendance save, 15% payment record,
ramping over 10 min. Run against staging at phase end from Phase 2 on. Results go in PROGRESS.md.

## 7. SCALABILITY GATE (every phase)
1. [ ] New lists are paginated, with indexes (academyId-first) for their filters.
2. [ ] No heavy work in requests.
3. [ ] No N+1 queries (checked with a query log / query-count test).
4. [ ] Performance budgets met with the large seed.
5. [ ] Migrations are backward-compatible.
6. [ ] Module boundaries respected (`check-boundaries` green).
