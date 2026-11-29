# 10 — Implementation Plan (build in this order)

Each phase ends with its **Definition of Done (DoD)**: typecheck + lint clean, unit tests green, e2e
journeys for the phase green, seed updated, PROGRESS.md updated, all new strings in AR & EN, screens checked
at 360px and 1440px in both RTL and LTR, **and all gates pass**:
- **Security Gate** (docs/12 §10, 7 items)
- **Scalability Gate** (docs/13 §7, 6 items)
- **Reliability Gate** (docs/14 §9, 5 items)
- **Tenant isolation suite** (docs/15 §9) green

Gate results are recorded in PROGRESS.md and every phase report ends with
`Security Gate X/7 · Scalability Gate X/6 · Reliability Gate X/5 · Tenant isolation: pass/fail` plus any item
not passed and the plan to fix it. The "Gates" line below each phase lists what is *new* for that phase;
the full gate checklists always apply.

## Phase 0 — Project setup
- Next.js 15 + TS strict, Tailwind v4, shadcn/ui, next-intl (ar/en, RTL), IBM Plex Sans Arabic.
- docker-compose: postgres, minio, mailpit. Prisma init. `.env.example` + zod env validation.
- Design tokens (`tokens.css`) exactly from `07-design-system.md`; base components restyled; app shell
  (sidebar, topbar, bottom tabs, branch switcher, language toggle, dark mode).
- Build a `/dev/ui` page showing every component (buttons, inputs, chips, cards, table, stat cards) — compare
  with `design/preview.html`.
- Tenancy foundation: `Academy` registry, `academyId` on all tenant tables, composite uniques, RLS
  policies, `zoomix_app` least-privilege DB role, tenant resolution by host, tenant-bound Prisma client.
- Security baseline: nonce CSP + security headers, correlation IDs, structured logger with redaction,
  `/api/health/live|ready`, env validation, gitleaks + Semgrep + `pnpm audit` scripts (`pnpm security`).
- DoD: shell renders in AR & EN, matches preview look.
- Gates: RLS + tenant isolation suite skeleton green; headers verified; health checks; restore test script.

## Phase 1 — Foundation
Auth (login, lockout, idle timeout, forced password change, reset) • permission matrix + scope layer + tests
(every matrix cell) • Users & roles (CRUD, Excel import) • Branches & rooms • Programs/levels/session
plans/prerequisites/grade schemes/rubrics/final-project briefs • Groups (create wizard + session generation +
holidays) • Audit log (helper + viewer) • Settings screens • Seed v1.
Security: argon2id + breached-password check, lockout + progressive delay, TOTP 2FA (mandatory Admin/Manager)
+ recovery codes, step-up re-auth, session rotation/absolute timeout/active sessions/log-out-all, privilege
change revokes sessions, password reset 30 min, phone OTP + email verification services, field-level
encryption (national ID, TOTP secrets) • Platform console (PLATFORM_ADMIN): academies CRUD/suspend, plans &
limits, usage, first-admin invite • Idempotency keys + optimistic concurrency helpers • Outbox + job
framework (retries, DLQ, tenant context).
DoD: each role logs in and sees only its sidebar & scope; audit entries for role change.
Gates: permission matrix (every cell incl. PLATFORM_ADMIN), IDOR + cross-tenant tests for every Phase-1
service, 2FA/step-up tests, STRIDE note for auth & tenancy.

## Phase 2 — Daily operations
Registration requests (public form + inbox) • Registration wizard (student file, prerequisite check, placement
test, group placement, waiting list, fee plan, first payment, receipt PDF) • Conflict engine + schedules
(instructor, student, room, branch) + room booking + makeup/cancel + meeting/recording links + .ics •
Attendance (instructor screen, manual entry, rates, absence alerts) • Payments & installments (record, allocate,
void, discounts w/ approval, overdue job, reminders, daily cash) • Notifications core (in-app, email,
console SMS) • Receptionist & instructor dashboards.
DoD: journey J-R1 under 5 min of clicks, J-I2 attendance; conflict tests all green; receipt numbering
concurrency test green.
Gates: idempotent payment/attendance/registration (double-submit tests), offline attendance queue, outbox
degradation test (SMS/email provider down), k6 peak scenario baseline, receptionist crawler test introduced,
upload hardening (magic bytes, prefix-bound signed URLs) for receipt PDFs.

## Phase 3 — Academic
Content (upload, signed URLs, approval, scheduled release, progress) • Assignments • Exams (builder, player,
timer, auto/manual grading) • Final projects (brief, submission, rubric evaluation, approval) • Gradebook +
grade batches + Head approvals inbox • Student portal complete (home, schedule, courses, assignments, exams,
grades, final project, dues, messages) • Messaging.
DoD: segregation-of-duties tests (student never sees unapproved content/grades; receptionist crawler test
finds no academic data).
Gates: file upload pipeline (allowlist, magic bytes, virus-scan hook, tenant prefix), rich-text sanitization,
exam server-side timer integrity, optimistic concurrency on gradebook, query-count budgets on student pages.

## Phase 4 — Completion & monitoring
Certificate eligibility job + nominate/approve/issue/print/hand-over + PDF + public verify • Reports (all in
09) with PDF/Excel export • Manager, Head & Admin dashboards • Announcements • Surveys • KPI definitions,
cycles, calculation job, manual review, publishing, instructor KPI view.
DoD: KPI calculation unit tests with fixtures for each indicator & re-scaling; end-to-end chain journey (A)
passes from registration to verified certificate.
Gates: all reports/exports run as jobs with tenant context and CSV-injection protection, step-up on export,
dashboard aggregates via materialized stats, impersonation (reason, time-limit, banner, audit, notify),
tenant data export & deletion with grace period.

## Phase 5 — Launch readiness (functional)
Full e2e regression per role • accessibility pass (axe) • performance pass (seed 5k students) • security
headers & rate limits • data migration tool (Excel templates for students, groups, balances) • `ops/DEPLOY.md`,
`ops/BACKUP-RESTORE.md` (with restore test), user guides per role (short markdown in `docs/guides/`), large seed
(3 academies × 5k students) for performance budgets, k6 peak test vs staging.
Gates: performance budgets met with the large seed; a11y (axe) zero serious issues; all runbooks drafted.

## Phase 6 — Security Verification & Launch Hardening (before Launch)
- Complete the **ASVS L2 checklist** item by item → `docs/security/ASVS-L2-checklist.md` (pass / N/A + evidence link).
- **Full OWASP ZAP active scan** against staging; fix all findings (or documented risk acceptance).
- Semgrep/gitleaks/`pnpm audit` clean; dependency review; CSP report-only → enforce verified.
- Tenant isolation suite + RLS-with-app-checks-disabled run against a production-like dataset.
- DR drill: full restore from cross-region backup within RTO; per-tenant restore drill.
- Runbooks final: `ops/DEPLOY.md`, `ROLLBACK.md`, `BACKUP-RESTORE.md`, `INCIDENT.md`, `DR.md`; status page.
- **External penetration test scope document** (`docs/security/pentest-scope.md`): targets, roles & test
  accounts in two academies, out-of-scope, rules of engagement, timeline.
- DoD: all three gates 100 %, tenant isolation pass, ASVS L2 checklist complete, pentest scheduled.

## Launch
Go-live only after Phase 6 DoD.
