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

## Hosting (2026-11-29)
- [x] Private GitHub repo `quantumsoft-solution/zoomix-lms`; push to `main` = production deploy on Vercel (`zoomix-lms`)
- [x] Neon Postgres (us-east-1) with the least-privilege `zoomix_app` role (NOBYPASSRLS), 67 forced-RLS tables; migrations as owner during `vercel-build`
- [x] Public URL **https://quantumsoft.solutions/zoomix-lms**:
  - company-site rewrite (PR #10, CI green, preview-verified, merged);
  - `basePath=/zoomix-lms`, single-tenant path mode (D39);
  - real login verified through the proxy.
- [x] Platform console: https://zoomix-lms-console.vercel.app/zoomix-lms/ar/platform
- [x] Serverless jobs: `after()` drain + Vercel Cron safety net (D40)
- [ ] Production SMTP and S3 provider: not configured yet (emails logged, exports not durable)

## Phase 2 — Daily operations ✅ (2026-11-29)
Plan: finance core (pure) → payments → registration/waiting list/transfer → attendance → schedule ops →
actions → wizard → receipts → student file → attendance screen → schedules/rooms → payments page →
dashboards → public form → seed v2 → tests/e2e → gates.

- [x] **Registration wizard (J-R1):**
  - student file (dedupe by phone/email/national ID), prerequisites (placement pass / manager override, audited);
  - group placement within capacity (row lock) or waiting list, hybrid in-person seats ≤ room;
  - fee plan (full/N installments, discount with reason; > 15% → pending manager approval, D9);
  - first payment + receipt — **one transaction, idempotent**;
  - e2e ≈ 2 s automated (≪ 5 min).
- [x] Registration requests: public form (rate limit + honeypot) → branch inbox (kanban, notes, state machine) → convert to the prefilled wizard
- [x] Waiting list FIFO offers; transfer between groups keeps history and moves the fee plan
- [x] **Payments (M12):**
  - record (allocation oldest-first / chosen installment, ≤ remaining), gapless receipts per branch-year (row lock; 20-way concurrency test);
  - void (reason + step-up + audit, receipt kept); discount approval (no self-approval);
  - overdue list with call/WhatsApp, daily cash by method, follow-up notes;
  - daily finance job (OVERDUE + reminders −3/0/+3, idempotent).
- [x] Receipt: A5 print page, bilingual, Arabic amount in words, VOID watermark (PDF via browser print — D43)
- [x] **Attendance (M7):**
  - one-screen marking (all present, 44px segments, sticky save); offline queue with idempotent retry and sync chip;
  - window rules (instructor −15 min/+48 h; admin/receptionist with reason); edits audited;
  - rates; absence warning/exceeded flags + notifications (D42); session → HELD + actualStartAt;
  - e2e ≈ 2 s (≪ 30 s).
- [x] **Schedules (M6):** week view (Sat start, academy TZ) for all roles; `.ics`; meeting/recording links; cancel (notify, free room); makeup (conflict-checked); room booking (own branch, conflict-checked)
- [x] **Dashboards:**
  - reception: quick actions, today's sessions, overdue, requests, absence alerts, cash today;
  - instructor: Today, next session countdown, missing links;
  - student: next session, next installment, attendance; student dues & receipts.
- [x] Student file (profile, enrollments + transfer, attendance, dues & payments, follow-up notes — **no grades tab**)
- [x] Seed v2 (non-destructive upgrade): 117 fee plans, 156 receipts (1 voided), 10 overdue, 912 attendance marks (5 warned, 1 over the limit; Mariam 2 absences), 8 requests in all states — 0 blocking conflicts
- [x] Tests: **278 unit/integration** + **28 e2e** (incl. receptionist crawler over every built route)

### Phase 2 gate results (2026-11-29)
**Security Gate 7/7**
- [x] 1. 14 new Server Actions via `defineAction` (+ public form via requireTenant, cron via secret, `.ics` via guardedRoute); cross-branch, cross-group and cross-tenant tests for payments, registration, attendance and schedule
- [x] 2. Matrix + tenant isolation green; **receptionist crawler** green (all built routes; other areas 404; no academic data shapes in reception pages/APIs)
- [x] 3. zod on all inputs (+ blank/branch regression fixed); audit on payments, voids, discounts, attendance edits/manual entries, overrides, transfers, cancellations, makeups, bookings, request changes
- [x] 4. gitleaks ✓ (`.env.local` from `vercel link` allowlisted; it is git-ignored), Semgrep ✓, `pnpm audit` ✓
- [x] 5. ZAP baseline: no unaccepted medium+
- [x] 6. Step-up on void; rate limits on the public form; Origin allow-list for the proxied public origin
- [x] 7. STRIDE note §Phase 2

**Scalability Gate 5/6**
- [x] 1. New lists bounded/paginated (payments keyset; overdue/requests/calendar bounded); indexes academyId-first
- [x] 2. Reminders/overdue run as jobs; notifications via outbox; nothing heavy in requests
- [x] 3. No N+1 (includes/groupBy; placement and absence flags in bounded batches)
- [~] 4. Per-request TTFB **46–88 ms** (student home, attendance page, payments; budget 300 ms) ✅.
  - k6 peak mix on ONE local Node instance: p95 318 ms @10 VUs, 894 ms @30 VUs (≈ 50 req/s per instance, CPU-bound).
  - Added a per-academy settings cache.
  - **Plan:** run the k6 peak test against a staging deployment (horizontal scaling) in Phase 5 — not against production without approval.
- [x] 5. No schema migration this phase (seed-only), backward compatible
- [x] 6. Boundaries green (fee-plan move and session writes routed through their owners)

**Reliability Gate 5/5**
- [x] 1. Registration, payment + receipt, void, attendance save, transfer, cancel/makeup are transactional; register/payment/attendance/group-create are idempotent
- [x] 2. `finance.daily` job: singleton per academy-day, idempotent reminders, retries + DLQ
- [x] 3. Attendance works offline (local queue + retry); SMS/email through the outbox; production without SMTP falls back to logging, not failing
- [x] 4. Health checks unchanged; `action.failed` / `route.failed` structured logs; prod health OK
- [x] 5. Restore test PASS

**Tenant isolation: PASS**

## Phase 3 — Academic ✅ (2026-11-29)
- [x] Storage: S3 driver + `StoredObject` DB fallback (D45). Uploads are validated (allowlist, magic bytes, virus-scan hook, size cap) and downloads use 5-min HMAC-signed URLs.
- [x] M8 Content: upload → submit → Head approve/return (comment required, never own work). Release modes: ON_APPROVAL / AT_DATE / ON_SESSION (opens when the session is HELD). Copy to other groups. View tracking and progress.
- [x] M9 Assignments: publish, late flag + penalty, resubmit until graded, idempotent submit. Exams: builder (5 question types), shuffle, server timer, autosave, Arabic-aware SHORT matching, auto-score, essay queue, best attempt counts.
- [x] M10 Final projects: versioned submissions, rubric evaluation, Head approve/return. Approval writes an APPROVED grade.
- [x] M11 Gradebook: weighted total (missing components re-scaled), live attendance component (D44), batches submit → approve/return, Admin amend (step-up + reason + audit).
- [x] M14 Messaging: student ↔ current instructor (D48), group threads, unread state.
- [x] UI: academic tabs on group pages (instructor/head/admin/manager), Head approvals inbox (bulk approve for content), student portal (courses, assignments & exams, exam player, grades, final project, messages), messages for instructor/head/reception.
- [x] Seed v3 (non-destructive upgrade): content in every state, assignments/exams with draft/submitted/approved grades, final projects approved/evaluated/submitted/returned, message threads. Mariam: one approved grade, one pending assignment, an open exam.
- [x] Tests: **298 unit/integration** (+20 academic) and **35 e2e** (+5: J-I3→J-H1→J-S3, J-S4 exam, J-S5 grades, segregation, @mobile)

### Phase 3 gate results (2026-11-29)
**Security Gate 7/7**
- [x] 1. 25 new Server Actions via `defineAction`; uploads/files via `guardedRoute`/HMAC. Every query is scoped (OWN_GROUPS / SUPERVISED / SELF).
- [x] 2. Matrix + tenant isolation green. Receptionist crawler green over all new routes. Segregation-of-duties tests: content, grades and final projects (self-approval blocked, instructor 403, student blind until approval).
- [x] 3. zod on all inputs. Audit on content submit/approve/reject/copy, grading, batch submit/approve/return, amend, and final-project evaluate/approve/return.
- [x] 4. gitleaks ✓, Semgrep ✓, `pnpm audit` ✓ no high/critical
- [x] 5. ZAP baseline: no unaccepted medium+
- [x] 6. Step-up on amending an approved grade. Upload rate limit + file validation. Answer keys are never sent to students (e2e check).
- [x] 7. STRIDE note §Phase 3

**Scalability Gate 5/6**
- [x] 1. All new lists bounded (`take`); indexes academyId-first (content by group+status, messages by thread+time)
- [x] 2. Notifications via the outbox; uploads streamed to storage; nothing heavy in requests
- [x] 3. No N+1 (gradebook = 5 parallel bounded queries; approvals = 3)
- [~] 4. TTFB on new pages **56–146 ms** (gradebook 115 ms median; budget 300 ms) ✅. The k6 staging test is still pending (carried from Phase 2, planned for Phase 5).
- [x] 5. One additive migration (`StoredObject`), backward compatible
- [x] 6. Boundaries green (final projects write grades through `grades.approvedFinalProjectGradeTx`; attendance releases content through `content.releaseOnSessionTx`)

**Reliability Gate 5/5**
- [x] 1. Submissions, grading, batch decisions and final-project decisions are transactional; assignment/final-project submits are idempotent; amend uses optimistic version
- [x] 2. The exam timer is server-authoritative; expired attempts are finalized on access; the player flushes pending answers before submit (D49)
- [x] 3. Storage falls back to the DB driver when S3 is absent; email falls back to logging
- [x] 4. Health checks unchanged; structured `action.failed` logs
- [x] 5. Restore test PASS (migrations=5, rls_tables=68)

**Tenant isolation: PASS**

## Phase 4 — Completion & monitoring ✅ (2026-11-29)
- [x] M13 Certificates: eligibility rule (attendance, weighted grade, approved & passed final project, optional no-dues) as a nightly + on-demand job. Head nominates (bulk), Manager approves (issues a gapless `CERT-YYYY-NNNNNN` + verification code) or rejects with a reason. A4-landscape print with QR (D52). Own-branch reception hands over. Admin revokes (step-up + reason). Student page. Public `/verify/[code]` (minimal fields, rate-limited, shows "revoked").
- [x] M16 KPIs: 8 indicators as pure functions with drill-down IDs; missing indicators excluded and weights re-scaled; peer rank within program + level; bands. Definition versions are Head-only (weights = 100). Cycles; calculation as a tracked job; Head structured review (4 × 25); publish; instructor "My KPIs" (gauge, breakdown, trend, survey averages); Manager/Admin read-only.
- [x] M17 Surveys: templates, rounds per group (manual + automatic at mid/end of a level), one anonymous response per student, aggregates only at ≥ 3 responses, feeds the KPI feedback indicator.
- [x] M14 Announcements: audience clamped to the author's matrix scope (Admin/Manager: anyone; Head: instructors; Instructor: own groups; Reception: own branch), in-app fan-out, feed on every home.
- [x] M15 Reports: 11 reports (docs/09 §3) through the owning module's scope; filters, summary, chart (Recharts) and table; Excel export as a job (requester scope, formula-injection-safe cells, step-up); print/PDF layout.
- [x] Dashboards: Manager (KPI cards, 12-month revenue, branch comparison, lowest occupancy, KPI leaderboard top/bottom 5, pending approvals), Head (approval counters with oldest age, supervised instructors with KPI + alerts), Admin (system health). All read materialized `DailyStat` rows (D54).
- [x] Platform: support sessions (TOTP step-up, reason, ≤ 60 min, single-use 2-minute entry code, red banner with end time + End now, every request audited, admins notified at start/end, auto-expiry sweep, console can end its own open sessions) (D55). Tenant export ZIP (JSON per table, students workbook, all files, credentials stripped) from Admin settings (step-up) or console request. Purge after the 30-day grace period (FK-ordered, AuditLog retained with anonymized users — D53).
- [x] Seed v4: surveys (81 responses; Mariam has an open survey), KPI definition v1 + PUBLISHED previous cycle + OPEN current cycle, certificates (2 handed over, 8 issued, 4 nominated, 2 eligible — real eligibility gives 16, not 20), 3 announcements, daily stats.
- [x] Tests: **336 unit/integration** (+22 pure KPI/eligibility/survey/audience/purge/zip, +16 service chains) and **42 e2e** (+7: Journey A registration → verified certificate, KPIs, student survey/certificate, receptionist reports + export step-up, support session, @mobile)

### Phase 4 gate results (2026-11-29)
**Security Gate 7/7**
- [x] 1. 16 new Server Actions via `defineAction`; platform actions via `platformMutation` + TOTP; `/api/support/enter` is single-use + rate-limited (allow-listed in check-guards with rationale)
- [x] 2. Matrix + tenant isolation green; receptionist crawler green over every new route (no academic reports, no KPI/survey data); scope tests per report
- [x] 3. zod on all inputs; audit on certificate nominate/issue/reject/handover/revoke, KPI definition/calc/review/publish, survey templates/rounds, announcements, exports, support sessions (`support.request` per page)
- [x] 4. gitleaks ✓, Semgrep ✓ (fixed: rootPrisma in a platform action → moved into the platform layer), `pnpm audit` ✓
- [x] 5. ZAP baseline: no unaccepted medium+
- [x] 6. Step-up on report export, academy export, certificate revoke, support session (TOTP); export cells formula-safe; tenant exports can't be downloaded from a support session
- [x] 7. STRIDE note §Phase 4

**Scalability Gate 5/6**
- [x] 1. Lists bounded; DailyStat indexed `academyId, day`; reports use bounded reads (≤ 20k rows) with an explicit group filter for per-student progress
- [x] 2. Exports, KPI calculation, eligibility, survey rounds, stats, tenant export and purge are jobs (tenant context, singleton keys)
- [x] 3. No N+1 in dashboards (materialized rows + bounded `groupBy`)
- [~] 4. TTFB: dashboards 67–127 ms (Manager 117 ms after moving branch comparison to DailyStat), reports 70–134 ms, verify 43 ms (budget 300 ms) ✅. The k6 staging test is still pending (Phase 5).
- [x] 5. Migrations additive (`DailyStat`, `ImpersonationGrant` handoff columns); drift on tenant FKs documented (D51)
- [x] 6. Boundaries green (stats/kpis/certificates write only their own tables; tenant purge lives in the platform layer)

**Reliability Gate 5/5**
- [x] 1. Certificate issue (number + code) is one transaction with a row-locked sequence; nomination/handover/revoke are state-machine checked; survey response unique per round
- [x] 2. Every job is idempotent (eligibility refresh, auto rounds, stats upsert, KPI recalculation keeps manual reviews, purge only when due)
- [x] 3. Stats refresh lazily when stale; dashboards degrade to "no data"; support sessions auto-expire
- [x] 4. Health unchanged; `export.started`, `tenant.export.done`, `tenant.purged` security logs
- [x] 5. Restore test PASS (migrations=7, rls_tables=69)

**Tenant isolation: PASS**

## Phase 5 — Launch readiness ✅ (2026-11-29)
- [x] Large seed: `pnpm db:perf:setup` builds `zoomix_perf` with 3 academies × 5,000 students (15,000), about 1,000 running groups, 12k sessions, 89k attendance rows, 15k fee plans and 18.5k payments. `seed-large.ts` refuses any DB not named `*_perf` (D58).
- [x] Performance pass with the large seed (`e2e/perf/phase5-budgets.spec.ts`, 20 loads per screen, every sidebar screen of all 6 roles):
  - Fixes: Intl formatter cache; reports aggregate in the DB (`groupBy`) instead of O(groups × rows) loops; week schedule fetches ids first and details only for the rows rendered (≤ 25 per day + "show all"); unused per-session attendance count dropped; reports render ≤ 200 rows / 40 chart bars (the Excel export has everything); dashboard stats are stale-while-revalidate; Recharts split into a dynamic chunk.
  - Results:
    - Admin reports: p95 5.4 s → 0.64 s.
    - Week schedule: 2.0–4.7 s → 0.20–0.34 s.
    - Every other screen: p95 < 300 ms, except single-sample laptop jitter up to about 303 ms on reception payments and schedule. Re-runs give 136–303 ms; the services alone take ≤ 100 ms.
    - Reports: p95 0.37–0.64 s (budget 1 s).
- [x] JS per route: `pnpm check:bundle` covers 152 routes. The largest is 185 KB gzip, median 179 KB (budget 200). Recharts had pushed the completion pages to 317 KB before the split.
- [x] k6 against a staging-like local production build on the large seed (one Node process plus Postgres on the same laptop, mix 60/25/15). Reports are under `reports/` (gitignored).
  - With 3 s think time: 20 VUs → p95 133 ms; 40 VUs → p95 171 ms, p99 307 ms; 0 errors.
  - Closed loop (no think time): about 33 req/s per process, after which it saturates. Reception payments is the heaviest page at about 13 req/s per process (four scoped joins over the branch's enrollments).
  - The 5k-VU peak needs horizontally scaled staging (Phase 6).
- [x] Accessibility: `e2e/journeys/phase5-regression.spec.ts` crawls every sidebar screen plus the first detail page of each list, for all 6 roles, at 1440 and 360 px. Each page must return 200, show no error boundary, log no console errors, have no horizontal scroll, and pass **axe WCAG 2 A/AA with zero serious/critical** findings. The public pages pass too. Fixes:
  - AA tokens (D56).
  - `cn()` no longer drops `text-white` (that bug made primary buttons ink-on-indigo).
  - Progress bars have names.
  - Scroll regions are focusable.
  - Mobile "More" tab: the page didn't exist (404); it now exists for students and instructors.
  - next-intl `timeZone`/`now` on the client.
- [x] Full e2e regression per role: **59 e2e** pass (42 from earlier phases + 17 new).
- [x] Security headers e2e on pages, API, files and 404 (CSP nonce + strict-dynamic, frame-ancestors, HSTS, nosniff, XFO, Referrer-Policy, Permissions-Policy, COOP, X-Request-Id, no X-Powered-By).
- [x] Rate limits verified (`tests/services/limits.test.ts`): reset, public form, per-tenant isolation, exports. Newly wired: `export` (report + academy exports), `impersonate`, and `upload` (migration). The first two were defined but never called.
- [x] Data migration tool (Admin → "Data migration"): Excel templates plus validate → confirm → job for **groups** and **enrollments with opening balances**, through the owning services. Students and instructors use the M1 import. Tests: 5 integration + 2 e2e (D57).
- [x] Runbooks: `ops/DEPLOY.md`, `ops/ROLLBACK.md`, `ops/BACKUP-RESTORE.md` (Neon PITR section + local restore test), `ops/INCIDENT.md`.
- [x] User guides per role in `docs/guides/` (Arabic first, English summary).
- [x] Tests: **346 unit/integration** (+10) and **59 e2e**.

### Phase 5 gate results (2026-11-29)
Phase DoD: performance budgets met with the large seed ✅ · axe zero serious ✅ · all runbooks drafted ✅

**Security Gate 7/7**
- [x] 1. New mutations via `defineAction` (migration validate/confirm); the template route uses `guardedRoute` and is Admin-only (receptionist 403 e2e)
- [x] 2. Matrix + tenant isolation green; migration batches are tenant-, creator- and kind-bound
- [x] 3. zod + xlsx magic bytes + formula rejection; audit through the owning services (group.create, enrollment.create, payment)
- [x] 4. gitleaks ✓, Semgrep ✓, `pnpm audit` ✓
- [x] 5. Security-header e2e green (ZAP baseline unchanged from Phase 4; the full active scan is Phase 6)
- [x] 6. Rate limits verified and the missing ones wired (export, impersonate, upload)
- [x] 7. STRIDE note §Phase 5

**Scalability Gate 5/6**
- [x] 1. New lists bounded (week view per-day cap, report screen caps, migration row caps)
- [x] 2. Imports run as jobs; stats refresh in the background (stale-while-revalidate)
- [x] 3. No N+1 or O(n·m) in the reports and week view (DB `groupBy`, map bucketing, two-phase fetch)
- [~] 4. Per-screen budgets met with the large seed: TTFB p95 < 300 ms (laptop jitter noted), reports < 1 s, JS ≤ 185 KB. The k6 **5k-VU** peak against real staging is still pending. Locally, 40 VUs with think time give p95 171 ms on a single process.
- [x] 5. No schema migration this phase (seed/scripts only)
- [x] 6. Boundaries green (data-migration owns no tables; it writes only through services)

**Reliability Gate 5/5**
- [x] 1. Migration rows idempotent (per-row keys; re-running the job creates nothing new — tested)
- [x] 2. Jobs registered in both worker and drain; stats SWR uses a singleton key per academy-hour
- [x] 3. Dashboards never block on a recompute; charts load lazily with a skeleton
- [x] 4. Runbooks: deploy / rollback / backup-restore / incident
- [x] 5. Restore test PASS (migrations=7, rls_tables=69, tables_match=yes)

**Tenant isolation: PASS**

## Phase 6 — Security Verification & Launch Hardening ✅ (2026-11-30)
Gaps between docs/12–14 and the code, found while drafting the ASVS checklist, were fixed first:
- [x] **PDPL data-subject procedure (D60):**
  - Admin export: JSON + files ZIP job.
  - Erasure by anonymization: needs the typed student code, a reason and step-up. Blocked while the student has active enrollments, and never allowed from a support session.
  - Retention: students inactive 5 y are anonymized daily; sign-in attempt rows are kept 90 d; expired sessions are removed.
- [x] Consent (D61): required checkbox on the public form; wizard consent by the student or a guardian (< 18); versioned `/privacy` notice; consent shown on the student file.
- [x] Security alert rules (failed logins per tenant, denials per user, exports > 1,000 rows or a full academy export, impersonation) → `alert.*` security log + admin notification.
- [x] CSP `report-uri /api/csp-report`: capped, rate-limited, logs `csp.violation`.
- [x] Maintenance windows (D62): set from the console, ≤ 24 h, audited. Banner 48 h ahead, read-only writes (503 `maintenance`), public `/status` page.
- [x] `ErrorReporter` (Sentry store API when `SENTRY_DSN` is set) with PII scrubbing, wired into actions, routes and job failures.
- [x] Tooling:
  - ClamAV INSTREAM adapter, fail-closed (D63).
  - `eslint-plugin-security` (D59).
  - CI on GitHub Actions: lint, types, tests on Postgres with the RLS roles, build, bundle budget, gitleaks, Semgrep, audit.
  - Opt-in gitleaks pre-commit hook.
  - Daily encrypted cross-region backup workflow (activates once its secrets exist).
- [x] ASVS fixes: password max 128 (V2.1.2), show/hide toggle + strength meter (V2.1.8/2.1.12), credential-change notifications (V2.2.3).
- [x] Activation-link handover (D64): a single-use set-password link handed over via WhatsApp, for accounts that have never signed in. Needed until email/SMS are configured.
- [x] ZAP active-scan finding: NUL bytes in URLs/inputs reached PostgreSQL (500). Now rejected in middleware (400) and in `defineAction`. Unit and e2e tests added.

Verification:
- [x] **ASVS 4.0.3 L2 checklist**, item by item → `docs/security/ASVS-L2-checklist.md` (Pass/N/A/Ops with evidence; 3 open launch items G1–G3; 3 accepted deviations).
- [x] **ZAP full active scan**, authenticated as Admin against the production build on a restored DB.
  - Two runs, 22 active rules: SQL injection (incl. timing variants), XSS reflected/persistent, path traversal/RFI, SSI, RCE/ShellShock, source disclosure. Passive scan over the whole spidered app.
  - Real finding: NUL bytes → DB error 500. Fixed (400 + validation) and tested.
  - Remaining alerts are risk-accepted with evidence in `ops/zap-baseline.conf`: Medium 10055 (style-src inline), Medium 10202 (Server Actions use Origin/Host checks, not tokens), High 10062 (false positive — "card number" regex inside record ids; no card data stored).
  - Run 1 exhausted the Docker VM memory, run 2 was capped at 2.5 GB. The remaining slow rules are left for the external pentest.
- [x] Semgrep / gitleaks / `pnpm audit` clean.
- [x] **Tenant isolation, RLS only (app checks off):**
  - `zoomix_perf`: 3 academies × 69 tables × 230,186 rows → PASS.
  - Real Neon staging: 2 academies → PASS.
  - Re-homing a row to another academy and foreign inserts are rejected on every table.
- [x] **DR drill** `pnpm ops:dr-drill` (backup → restore → serve → health + login → per-tenant wipe and restore): PASS. RTO 20 s locally (target 2 h); 75,558 tenant rows restored in 51 s.
- [x] Runbooks final: DEPLOY, ROLLBACK, BACKUP-RESTORE, INCIDENT, **DR**.
- [x] External pentest scope: `docs/security/pentest-scope.md`.
- [x] **Staging**:
  - A separate Neon database on the free plan (Vercel marketplace), connected to Preview only.
  - Its own keys, plus an app role without RLS bypass.
  - Academies A/B on separate hosts: `zoomix-lms-staging`, `-b` and `-console` (`.vercel.app`).
  - Protected by Vercel Authentication, with an automation bypass secret for k6 and testers.
- [~] **k6 on staging** (from Cairo, think time 3 s):
  - 25 VUs → p50 673 ms, p95 1.04 s, 0 errors.
  - 100 VUs → saturates at ≈ 10 req/s (p95 10 s), 0 errors.
  - Causes: Neon **free** compute (0.25 CU) and the US-East region (≈ 150 ms RTT from Egypt per round trip).
  - Launch plan: move to **fra1 + Neon eu-central-1**, use a paid Neon plan with autoscaling, and run the 5k-VU peak from k6 Cloud.

### Phase 6 gate results (2026-11-30)
**Security Gate 7/7**
- [x] 1. New endpoints: privacy/migration/handover actions via `defineAction` (step-up); csp-report allow-listed with rationale; cross-scope + cross-tenant tests
- [x] 2. Matrix, receptionist crawler and tenant isolation green (+ RLS-only on 230k rows and on Neon staging)
- [x] 3. zod on all new inputs + NUL rejection; audit on DSR export/erase/retention, handover links, maintenance (platform audit)
- [x] 4. gitleaks ✓ Semgrep ✓ `pnpm audit` ✓ (+ eslint-plugin-security, CI)
- [x] 5. ZAP: baseline clean; full active scan → 1 real finding fixed, 3 alerts risk-accepted with evidence
- [x] 6. Headers + CSP reporting; rate limits on DSR export; step-up on DSR and handover
- [x] 7. STRIDE §Phase 6

**Scalability Gate 5/6**
- [x] 1, 2, 3, 5, 6 as in Phase 5 (privacy/retention are bounded jobs; no schema rewrite, additive columns only)
- [~] 4. 5k-VU peak not met on staging free tier from Egypt. Needs the region move + a paid DB plan + a cloud load generator (owner decisions, costs)

**Reliability Gate 5/5**
- [x] 1. DSR/retention transactional; files deleted after commit; handover link invalidates older links
- [x] 2. New job `privacy.export` registered in worker + drain; retention inside the idempotent `academy.daily`
- [x] 3. ClamAV fail-closed with retryable error; maintenance read-only; status page
- [x] 4. ErrorReporter + alert rules + status page
- [x] 5. Restore test + full DR drill PASS

**Tenant isolation: PASS**

**Launch blockers (owner actions):**
- SMTP provider (G1-adjacent).
- SMS provider (G1).
- Log drain (G2).
- clamd host (G3).
- S3 for files + backup secrets.
- Region move + paid DB.
- External pentest booking.
- Vercel git-author email.
