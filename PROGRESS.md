# PROGRESS

Legend: [x] done · [~] partial / in progress · [ ] not started

## Phase 0 — Project setup + standards foundation
Plan: scaffold → tokens & components → shell → tenancy foundation (academyId, RLS, roles) → auth core →
security baseline → tests → seed → gate checks.

- [x] Next.js 15.5 + TS strict, Tailwind v4, next-intl (ar default / en, RTL), IBM Plex Sans Arabic + Inter
- [x] docker-compose: Postgres 16, S3 (SeaweedFS, D17), Mailpit; `.env.example` + zod env validation
- [x] Prisma schema for the **whole** data model (docs/04) + platform & infra tables (docs/15, docs/14)
- [x] Design tokens exactly from docs/07 (`src/styles/tokens.css`), dark mode, logical-property lint rule
- [x] Base components: Button, Input/Select/Phone/Field, Card/PageHeader, StatusChip/ModeChip/CountBadge,
      StatCard, DataTable (stacked cards on mobile), Tabs, Modal/Drawer, Stepper, Toast, Dropdown, Avatar,
      Progress/ProgressRing, EmptyState, AttendanceSegment
- [x] App shell: sidebar generated from the permission matrix, topbar (search, branch switcher for ALL-scope
      roles, fixed branch for receptionist, AR/EN toggle, bell, user menu with dark mode + logout),
      mobile drawer, bottom tabs (student & instructor), impersonation banner
- [x] `/dev/ui` component gallery (dev-only) mirroring `design/preview.html`
- [x] i18n: every string in `src/messages/{ar,en}.json` (245 keys), `react/jsx-no-literals` lint rule,
      `pnpm i18n:check` parity
- [x] **Multi-tenancy foundation (docs/15):** `Academy` registry; `academyId` on 66 tables with
      DB default from context; composite uniques; academyId-first indexes; RLS ENABLE+FORCE policies via
      `zmx_apply_tenancy()`; `zoomix_app` least-privilege role; tenant-bound Prisma client + `tenantTx`;
      host-based resolution (`zoomix.localhost`, `demo2.localhost`, `console.localhost`)
- [x] **Auth core (docs/12 §2):**
  - argon2id, policy + breached-password check (local list + HIBP k-anon);
  - generic errors, progressive delay, lockout, failure-only per-account rate limit;
  - academy-bound DB sessions with idle + absolute timeout, rotation;
  - mandatory TOTP for Admin/Manager with recovery codes, step-up service;
  - 30-min single-use reset, password change revokes other sessions.
- [x] **Security baseline:**
  - nonce CSP + security headers + `X-Request-Id` (middleware);
  - redacting structured logger, AES-256-GCM field encryption, HMAC lookups;
  - `pnpm security` (gitleaks + Semgrep + audit, ZAP optional); custom Semgrep rules: no `$queryRawUnsafe`,
    no `rootPrisma` in services/app.
- [x] **Reliability baseline:**
  - `/api/health/live`, `/api/health/ready` (db/storage/queue, with timeouts);
  - timeout + circuit breaker; outbox-based `notify()`;
  - `pnpm ops:restore-test`; ops/BACKUP-RESTORE.md, ops/INCIDENT.md (drafts).
- [x] Auth screens: login, 2FA verify, 2FA enroll (QR + recovery codes), change password, forgot/reset,
      suspended; branded 404 / error pages; public landing (tenant-aware program list)
- [x] Seed v1 (docs/11):
  - ZOOMIX tenant: 3 branches, 7 rooms, travel times, all 9 named accounts, 120 students, 5 programs with
    14 levels, session plans, grade schemes, rubric, briefs and prerequisites;
  - 2nd academy `demo2`; platform operator.
- [x] Tests: 187 unit/integration (Vitest) + 15 e2e (Playwright, desktop 1440 + mobile 360, incl. CSRF)

### Phase 0 gate results (2026-11-29)
**Security Gate 7/7**
- [x] 1. New endpoints use requireTenant + assertCan + scopeWhere (auth actions, shell actions, area guards); cross-tenant tests (DB, session, e2e)
- [x] 2. Permission matrix (2,128 cells incl. PLATFORM_ADMIN) + tenant isolation green. *Receptionist crawler: no academic endpoints exist yet; the suite lands in Phase 2 per plan.*
- [x] 3. zod on every new input (all auth/shell Server Actions); lockout, 2FA, password changes audited
- [x] 4. gitleaks ✓, Semgrep ✓ (fixed: GCM tag length), `pnpm audit` ✓ no high/critical
  - fixed: zod 3 → 4; overrides for postcss, effect and deepmerge-ts;
  - 1 *moderate* remains: `uuid` via exceljs, tracked.
- [x] 5. ZAP baseline vs production build: 0 FAIL, 59 PASS. Fixed:
  - CSP `img-src https:` wildcard removed;
  - strict CSP on static files (`/robots.txt`, `/sitemap.xml`) incl. `form-action`;
  - `Cross-Origin-Resource-Policy` added.
  - Accepted with evidence (`ops/zap-baseline.conf`):
    - 10202 anti-CSRF token: Server Actions verified to abort cross-origin calls, new e2e test;
    - 10055 `style-src 'unsafe-inline'`: residual risk, re-reviewed in Phase 6.
  - `pnpm security --zap <url>` now fails only on unaccepted medium+ alerts.
- [x] 6. Headers (CSP nonce, HSTS in prod, XFO, nosniff, Referrer/Permissions-Policy) verified via curl;
      rate limits on login/2FA/step-up/reset; step-up service ready (wired to sensitive actions as they're built)
- [x] 7. STRIDE note: `docs/security/threat-model.md` §Phase 0

**Scalability Gate 6/6**
- [x] 1. No new lists yet beyond bounded ones (`take` on every findMany); all indexes academyId-first
- [x] 2. No heavy work in requests
- [x] 3. No N+1 (layout: 4 parallel count/lookup queries)
- [x] 4. Budgets: First-load JS 103–131 KB per route (< 200 KB). Large-seed perf from Phase 2 on.
- [x] 5. Migrations backward-compatible (fresh baseline; no data existed)
- [x] 6. Module boundaries: shared kernel only so far (auth, tenancy, audit, settings, notifications)

**Reliability Gate 5/5**
- [x] 1. Multi-step writes transactional (login session + counters, 2FA enroll, password change/reset with session revocation + audit)
- [x] 2. No jobs yet; the outbox is in place (relay job lands in Phase 1 with pg-boss)
- [x] 3. Provider failures degrade gracefully: HIBP outage → local list (tested); email via outbox
- [x] 4. `/api/health/live|ready` cover DB, storage and queue
- [x] 5. `pnpm ops:restore-test` PASS (66 RLS tables, matching row counts)

**Tenant isolation: PASS** (66/66 tables RLS forced; no-context = 0 rows; context A sees only A; cross-tenant
insert rejected; same email/phone/branch code in A and B; session from A rejected on B — unit + e2e)

## Phase 1 — Foundation ✅ (2026-11-29)
Plan: action/route guard layer → jobs + outbox → users (+import) → profile/security → branches → programs →
pure scheduling core (generator, conflict engine, state machines) → groups + wizard → audit & settings →
platform console → OTP/email verification → seed → tests → gates.

- [x] `defineAction` / `guardedRoute`: tenant → session (2FA done) → assertCan → zod → step-up → typed errors; Origin check on mutating routes
- [x] Idempotency keys (`withIdempotency`), optimistic concurrency (`updateVersioned`, settings per-key versions), gapless student codes (row lock)
- [x] pg-boss worker (`pnpm jobs`, `pnpm dev:all`):
  - retries with backoff, DLQ per queue, tenant context, per-academy outbox relay fan-out;
  - queue schema installed by migration (app role needs no CREATE on the database);
  - `BackgroundJob` progress + `/api/jobs/:id`.
- [x] Messaging: SMTP (Mailpit) + console SMS/WhatsApp behind `MessagingChannel`, timeouts + circuit breaker; delivery via outbox
- [x] Storage: S3 (SeaweedFS) driver + memory driver; `{academyId}/…` keys; 5-min signed URLs; foreign-prefix rejection
- [x] **Users & roles (M1):**
  - list (keyset pagination, filters, search), create (role-aware form, invite link 72h), detail;
  - privilege change (step-up + reason + audit + revoke sessions); admin password reset / 2FA reset;
  - Excel import (template, validate-all → confirm → job, per-row idempotency);
  - receptionist creates own-branch students only.
- [x] Profile & security: active sessions, log out other devices, 2FA status/enable, change password; notifications page
- [x] Branches & rooms (M2): CRUD drawers, capacity > 0, deactivation blocked with future bookings, travel times, plan limit
- [x] **Programs (M3):**
  - programs/levels/session plans/prerequisites/grade scheme (sum 100)/rubric (sum 100)/final-project brief;
  - Head = academic fields only (D35); a level with groups can't be deleted.
- [x] **Groups (M5):**
  - open-group wizard with live preview of generated sessions + conflicts (holidays, Cairo DST);
  - creation is transactional (group + sessions + room bookings + audit); auto code `G-{P}{L}-{B}-{nn}`;
  - assign/change instructor (head: supervised only, conflict + travel check, audit, notify);
  - status transitions by state machine; list/detail for all roles (scope-filtered).
- [x] Conflict engine (M6), all 5 types, pure + unit tested; session generator; state machines (docs/04 §15) pure + tested
- [x] Audit log viewer (filters, JSON diff, impersonation flag) + Excel export job (step-up) for Admin & Manager
- [x] Settings (M18): 8 sections, validation per key, step-up, per-key optimistic concurrency, audited
- [x] **Platform console (PLATFORM_ADMIN):**
  - separate login + mandatory TOTP;
  - academies list with aggregate usage; create academy; plan & limits;
  - suspend/resume/schedule deletion (30-day grace, TOTP step-up, revokes sessions, notifies admins);
  - first-admin invite; PlatformAuditLog.
- [x] Phone OTP + email verification services (UI wiring in Phase 2 registration)
- [x] `check-guards` + `check-boundaries` scripts in `pnpm lint`
- [x] Seed v1.1 (non-destructive upgrade): 12 groups (RUNNING/OPEN/COMPLETED, all 3 modes, full group + waiting list of 3, low-occupancy group), 180 sessions, 117 enrollments, Mariam in G-GD1-NC-07 (Sun & Tue 18–20, Room 2, Karim) — 0 blocking conflicts
- [x] Tests: **247 unit/integration** (Vitest) + **22 e2e** (Playwright, desktop 1440 + mobile 360)

### Phase 1 gate results (2026-11-29)
**Security Gate 7/7**
- [x] 1. All 20 new Server Actions via `defineAction`, 3 route handlers via guards (enforced by `check-guards`); cross-scope tests (other branch / other group / supervision) + cross-tenant tests for users, groups, branches, settings, audit, storage, OTP, email verification
- [x] 2. Permission matrix (2,128 cells) + tenant isolation suite green (67 RLS tables). *Receptionist crawler: still no academic endpoints (they arrive in Phase 2/3).*
- [x] 3. zod on every input (blank→undefined fix after an e2e caught `instructorId=""`); all sensitive changes audited (users, privileges, branches, rooms, programs, levels, plans, groups, assignments, settings, exports, platform actions)
- [x] 4. gitleaks ✓ (2 false positives refactored and marked), Semgrep ✓, `pnpm audit` ✓ no high/critical
- [x] 5. ZAP baseline: no unaccepted medium+ alerts
- [x] 6. Step-up on privilege changes, password/2FA resets, settings, audit export, platform status changes; rate limits on OTP send (phone + IP), platform login; headers unchanged
- [x] 7. STRIDE note: `docs/security/threat-model.md` §Phase 1

**Scalability Gate 6/6**
- [x] 1. Users, groups and audit lists use keyset pagination (≤ 100); every `findMany` is bounded; indexes academyId-first
- [x] 2. Import, export and notification delivery run as jobs; only light validation in requests
- [x] 3. No N+1: list queries use `include`/`_count`; conflict loader does 2 bounded queries
- [x] 4. Budgets: max first-load JS 156 KB (< 200). TTFB p95 for key pages is 49–158 ms (< 300 ms), measured with `e2e/perf`. The large seed comes in Phase 5.
- [x] 5. Migrations additive only (BackgroundJob, pgboss schema)
- [x] 6. `check-boundaries` green: services write only owned tables (+ kernel); cross-module reads only for validation (D37)

**Reliability Gate 5/5**
- [x] 1. Multi-step writes are transactional (user + profile + invite + outbox + audit; group + sessions + bookings + audit; privilege change + revocation + audit); create user / create group / import rows are idempotent
- [x] 2. Jobs: retryLimit 5 + exponential backoff + DLQ + idempotent handlers (import re-run creates no duplicates; tracked job skips DONE)
- [x] 3. Provider failure degrades gracefully: outbox retries with backoff; email/SMS/storage behind timeouts + circuit breakers. Worker smoke test: 18 events SENT, 9 emails in Mailpit.
- [x] 4. `/api/health/ready` covers DB, storage, queue; structured error logging with requestId (`action.failed`, `route.failed`)
- [x] 5. `pnpm ops:restore-test` PASS (4 migrations, 67 RLS tables, all row counts match)

**Tenant isolation: PASS**

## Phase 2 — Daily operations (next)
- [ ] Registration requests (public form + inbox, honeypot + rate limit), registration wizard (student file, duplicate check, prerequisite/placement, group placement, waiting list, fee plan, first payment, receipt PDF) — atomic + idempotent
- [ ] Schedules (instructor/student/room/branch calendars), room booking, cancel/makeup, meeting/recording links, .ics
- [ ] Attendance (instructor screen, offline queue, manual entry with reason, rates, absence alerts)
- [ ] Payments & installments (allocate, void, discount approval, overdue job, reminders, daily cash), gapless receipts (concurrency test)
- [ ] Receptionist & instructor dashboards; receptionist crawler test; k6 peak baseline
