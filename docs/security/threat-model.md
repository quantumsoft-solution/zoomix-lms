# Threat model (STRIDE) — per phase

## Phase 0 — Foundation: tenancy, auth core, shell
**New assets / entry points:**
- Host-based tenant resolution; login, 2FA, password change/reset forms.
- `AuthSession` cookies; `/api/health/*`; `/dev/ui` (dev only).
- Platform tables (Academy, PlatformUser).
- The DB roles `zoomix` (owner) and `zoomix_app`.

| STRIDE | Abuse case | Mitigation | Evidence |
|---|---|---|---|
| **S**poofing | Credential stuffing / brute force | argon2id; per-account failure rate limit (10/15 min) + per-IP (100/15 min); progressive delay; lockout after 5; mandatory TOTP for Admin/Manager | `tests/auth.test.ts` (lockout, rate limit, 2FA) |
| S | Replaying academy A's session on academy B | Session lookup runs in B's RLS context; host-only cookies | `tests/tenancy/isolation.test.ts`, e2e "academy B" |
| S | Spoofed `Host` header to pick a tenant | Only selects the tenant; still needs that tenant's session; unknown hosts → 404 | e2e + curl smoke |
| **T**ampering | Writing rows into another academy | RLS `WITH CHECK` + DB default `academyId` from context | isolation test "WITH CHECK" |
| T | Altering the audit trail | App role has INSERT/SELECT only + append-only trigger | isolation test "append-only" |
| **R**epudiation | Denying a sensitive action | AuditLog with actor, role, impersonator, IP, UA, requestId | `audit()` helper |
| **I**nfo disclosure | Cross-tenant reads via an app bug | 3 layers: scopeWhere(academyId) + RLS FORCE + no-context = zero rows | isolation suite (66 tables) |
| I | User enumeration on login/reset | Generic errors, dummy hash timing, identical reset response | auth tests |
| I | Stack traces / PII in logs | Branded error page (digest only); logger redaction | `error.tsx`, `logger.ts` |
| I | Secrets at rest (TOTP, national ID) | AES-256-GCM keyring with explicit tag length; HMAC lookups | security tests |
| **D**oS | Login/reset flooding, one tenant starving others | Rate limits keyed by academy + IP/account | `rate-limit.ts` |
| **E**levation | Using another role's area/API | Area guard + module guard → 404; matrix tested cell by cell | `permissions.test.ts`, e2e 404 test |
| E | App DB user bypassing RLS | `zoomix_app` NOSUPERUSER NOBYPASSRLS | isolation test "cannot bypass" |
| T | CSRF on Server Actions | Next.js Origin/Host check + SameSite=Lax | e2e "CSRF: a cross-origin Server Action call is aborted" |
| E | XSS / script injection | Nonce CSP with `strict-dynamic`, React escaping, `frame-ancestors 'none'` | curl header check |

**Residual risk / follow-ups:**
- The dev 2FA demo secrets file (`.demo-totp.json`, git-ignored, dev only).
- CSP `style-src 'unsafe-inline'` (needed by Next/Tailwind runtime styles); re-evaluate in Phase 6.
- ZAP baseline run 2026-11-29: 0 FAIL. The two accepted alerts are listed in `ops/zap-baseline.conf`, each with its evidence.

## Phase 1 — Foundation: users, branches, programs, groups, audit, settings, platform console
**New assets / entry points:**
- 20 guarded Server Actions; route handlers for the import template, job status and job download.
- Excel upload; the S3 object store; pg-boss queues; the outbox relay.
- The platform console host with its own identity store.

| STRIDE | Abuse case | Mitigation | Evidence |
|---|---|---|---|
| E | Receptionist creating staff accounts | Service-level rule (STUDENT only, own branch) → 403 | `users.test.ts` |
| E | Privilege escalation via role change | Admin only, never on self, step-up, reason, audit, revokes the target's sessions | `users.test.ts`, e2e step-up journey |
| E | Head assigning instructors outside supervision | `assertAssignable` → `instructorNotSupervised` | `groups-programs.test.ts` |
| E | Head editing prices | Field-level split (D35) → `commercialFieldsOnly` | `groups-programs.test.ts` |
| I | IDOR on users/groups/rooms by ID | Scoped lookups → 404 (foreign branch, foreign academy) | users/groups/system tests |
| I | Excel formula injection / malicious xlsx | Magic bytes (PK zip), formulas rejected, 5 MB cap, 5,000-row cap; export cells escaped | `users.test.ts` formula test, `safeCell` |
| I | Cross-tenant file access | Keys `{academyId}/…`; the signer rejects foreign prefixes and `..`; 5-min URLs; creator-only download | `system.test.ts` storage |
| T | Double submit (create user/group) | Idempotency keys per form | users & groups idempotency tests |
| T | Lost update on settings | Per-key version → ConflictError | `system.test.ts` settings |
| R | Denying a settings/role/branch change | Audit with before/after/reason/requestId; viewer + export (step-up) | audit viewer, `system.test.ts` |
| D | Import or export blocking requests | Both run as pg-boss jobs with progress, retries, DLQ | worker smoke test, `runImportJob` idempotent re-run test |
| D | A provider outage breaking user creation | Notifications go through the outbox; relay retries with backoff | outbox smoke: 18 events SENT, 9 emails in Mailpit |
| S | Platform operator account takeover | Separate identity; mandatory TOTP; lockout; failure-only rate limit; strict cookie | platform e2e |
| E | Platform reading academy data | Console shows aggregates only (counts); no academy module grants | `system.test.ts` usage keys |
| E | Queue schema as an escalation path | App role owns only `pgboss` (no tenant data); no CREATE on the database | migration `pgboss_schema` |

**Residual / follow-ups:**
- Impersonation is not built yet (Phase 4).
- Tenant data export/deletion jobs come in Phase 4; Phase 1 only sets the `PENDING_DELETION` state with its 30-day grace period.
- The ZAP baseline currently crawls the public and login pages only. Authenticated ZAP scans are planned for Phase 6.

## Phase 2 — Daily operations: registration, payments, attendance, schedules, public form
**New assets / entry points:**
- Money flows: fee plans, payments, receipts, voids, discounts.
- Attendance marks and absence flags.
- The public registration form (unauthenticated); the `.ics` feed; the receipt print pages.
- Serverless job draining and the Vercel cron endpoint.
- Production hosting behind the company-site proxy (`quantumsoft.solutions/zoomix-lms`).

| STRIDE | Abuse case | Mitigation | Evidence |
|---|---|---|---|
| T | Double receipt on double-click/retry | Idempotency keys on register, payment and attendance save; the server returns the stored result | `registration-payments.test.ts` (idempotent), attendance idempotent test |
| T | Receipt number gaps/duplicates under load | Row-locked `ReceiptSequence` per academy+branch+year inside the payment transaction | 20 concurrent payments → contiguous numbers |
| T | Partial registration (enrollment without fee plan) | One transaction: enrollment + fee plan + payment + receipt; a failure rolls everything back | "rolls back the enrollment" test |
| T/R | Silent edits to money or attendance | Voids instead of deletes (reason, step-up, audit); attendance edits after the first save are audited; manual entries need a reason | payments & attendance tests |
| E | Receptionist granting large discounts | Above 15% → `PENDING`, billed at list price; only Manager/Admin decide; never the requester (self-approval blocked) | discount test |
| E | Instructor editing attendance days later | Window [start − 15 min, end + 48 h]; after that only Admin (reason) or Receptionist manual entry (reason) | window test |
| E | Receptionist reaching academic data | No academic module grants; crawler e2e visits every built route as a receptionist (other areas → 404; no academic terms in reception pages or APIs); the student file has no grades tab | `phase2-operations.spec.ts` crawler |
| I | IDOR on fee plans/payments/sessions across branches or academies | Every lookup scoped (`payment`, `feePlan`, `session`, `room` entities) → 404 | IDOR tests (other branch, other academy) |
| S/D | Spam on the public form | Per-IP rate limit (5/h) + honeypot; identical success response for bots; validation of program/branch IDs inside the tenant | request test |
| S | Cron endpoint abuse | Constant-time Bearer `CRON_SECRET`; idempotent singleton jobs | `/api/cron/jobs` |
| S | CSRF via the proxied origin | Server Actions `allowedOrigins` = the public origin only; route-handler Origin allow-list | production login through the proxy |
| I | Receipt/ICS leakage | Scoped receipt reads; `.ics` contains only the caller's scoped sessions | `icsFor` test |

**Residual / follow-ups:**
- Production SMTP and S3 are not configured yet: emails are logged, and exports aren't durable.
- The receipt PDF is produced by browser print (D43); server-side PDF archiving comes in Phase 4.
- The k6 peak test against staging is still pending (the script is ready).

## Phase 3 — Academic: content, assessments, grades, final projects, messaging
**New assets / entry points:** content files (`/api/uploads`, `/api/files`), exam answer keys, grades and grade batches, final-project evaluations, message threads.

| STRIDE | Threat | Mitigation | Test |
|---|---|---|---|
| S | Forged download link / link sharing | HMAC-signed `/api/files` URLs, 5-min TTL, key must carry the tenant prefix; a URL is issued only after the content scope check | content: unapproved file → 404; foreign-tenant key refused |
| T | Student edits their score, or answers after the time is up | Scores are written by the server only; the timer is server-side (`expiresAt`); saving after expiry finalizes the attempt and is rejected | exam test (`noAttemptsLeft`, `attemptExpired`) |
| T | Instructor approves their own grades, content or final-project evaluation | `assertNotSelfApproval` on content, batches (submitter and every entry author) and final projects; the instructor has no approve grant (403) | academic tests + e2e approvals 404 for the instructor |
| R | A grade is changed silently after approval | Only an Admin can amend: needs step-up and a reason, is audited before/after, keeps APPROVED with `amended=true`, uses an optimistic version | `adminAmendGrade` test |
| I | Answer keys leak to students | The player payload drops `correct`; an e2e check scans the page HTML for a `correct` key | e2e J-S4 |
| I | Unapproved grades or content visible to students; classmates' grades | Scope SELF reads only APPROVED + released + ACTIVE enrollment; the student gradebook shows the student's own row only (D47) | academic tests + e2e J-S5 |
| I | Receptionist reads academic data | No grants on content, assessments, grades or final projects; no group tabs; the crawler covers every new route | e2e crawler + segregation test |
| E | Student messages arbitrary staff / other students | Direct threads only with a current instructor (D48), re-checked on every send; a thread is readable only by its participants | messaging tests (incl. cross-tenant) |
| D | Large or malicious uploads | Size cap (4 MB on the DB driver, 200 MB on S3), MIME allowlist + magic bytes, virus-scan hook, per-user upload rate limit | upload unit tests |

**Residual / follow-ups:** the virus-scan hook is a no-op until a scanner (ClamAV) is configured. The DB file driver is a stopgap until production S3 is configured.

## Phase 4 — Certificates, KPIs, surveys, reports, announcements, support sessions, tenant lifecycle
| STRIDE | Threat | Mitigation | Test |
|---|---|---|---|
| S | Forged certificate | Gapless number + 10-char random code; public verify reads the DB (QR → `/verify/{code}`), shows "revoked" | verify tests, e2e Journey A |
| S | Stolen support link | Single-use code, 2-minute window, hashed at rest, academy-bound, rate-limited; session absolute expiry = grant | impersonation test (reuse/other academy → null) |
| T | Instructor inflates own KPI | Only the Head edits definitions/reviews/publishes; raw data comes from audited sources; drill-down IDs stored | KPI tests (manager/instructor forbidden) |
| R | Silent certificate or KPI changes | Audit on every transition; definition versions immutable; cycles keep their version | audit assertions |
| I | Survey de-anonymization | Aggregates only at ≥ 3 responses, comments sorted, no student IDs in results | survey tests |
| I | Over-broad exports / reports | Each report uses the owning module's scope; the export job runs with the requester's own scope; cells formula-safe; step-up | report scope + export tests |
| I | Support staff exfiltrate tenant data | Tenant ZIP can't be downloaded from a support session; every page view audited; admins notified | download rule, `support.request` e2e |
| I | Public verify leaks data | Only name, program, level, issue date, status, number; rate-limited | verify tests (field set) |
| E | Announcement to unintended audience | Audience clamped by role scope (Instructor → own groups, Reception → own branch, Head → instructors) | clampAudience tests |
| D | Expensive dashboards / reports | Materialized DailyStat; bounded reads; heavy work in jobs | TTFB measurements |
| — | Deletion leaves data behind / deletes too much | Purge only when PENDING_DELETION + grace elapsed; FK-ordered delete in tenant context; other academies untouched | purge test |

**Residual / follow-ups:** the tenant AuditLog is retained after a purge (D53) and is removed by an ops runbook step (Phase 5/6 `ops/` docs). Support-session expiry notifications depend on the cron/drain cadence (Vercel cron is daily, plus after-action drains).

## Phase 5 — Launch readiness (data migration, performance, accessibility)
| STRIDE | Threat | Mitigation | Test |
|---|---|---|---|
| T | Bulk import writes wrong or out-of-scope data | Admin-only; validate every row first (no writes) → explicit confirm → job. Each row goes through the owning service (`createGroup`, `register`) with scope, capacity, conflicts and audit; per-row idempotency keys | `tests/services/migration.test.ts`, e2e migration spec |
| T | Malicious spreadsheet (formula / macro / zip bomb) | `.xlsx` magic bytes, 5 MB cap, formula cells rejected, row caps (500 groups / 5000 balances), values read as text | migration test (formula + non-xlsx) |
| E | Another academy's admin confirms a validated batch | Job lookup is tenant-scoped (RLS) + creator-bound + kind-bound | migration test (cross-academy → notFound) |
| D | Upload / export / support-session abuse | New limits wired: `upload` on migration validate, `export` on report and academy exports (per user), `impersonate` per platform operator | `tests/services/limits.test.ts` |
| D | Large academies slow every page | Week view: index-first fetch, details only for rendered rows (≤ 25/day + "show all"); reports aggregate in the DB (`groupBy`) and render ≤ 200 rows / 40 chart bars; dashboard stats stale-while-revalidate (no inline recompute); Intl formatter cache | `e2e/perf/phase5-budgets.spec.ts` on the large seed |
| I | Secrets in perf artifacts | `seed-large` refuses non-`*_perf` DBs; k6 cookies go to `reports/` (gitignored, 0600); perf TOTP file outside the repo | gitleaks clean |
| — | Inaccessible UI excludes users | axe WCAG 2 A/AA crawl of every role screen at 1440 and 360 px; AA color tokens (D56) | `e2e/journeys/phase5-regression.spec.ts` |

**Residual:** full 5k-VU k6 peak needs a horizontally scaled staging environment (Phase 6). The client i18n bundle ships every namespace, about 48 KB uncompressed per page. Trimming it to the client namespaces is a follow-up.

## Phase 6 — Security verification & launch hardening
| STRIDE | Threat | Mitigation | Test / evidence |
|---|---|---|---|
| I | Data-subject export abused to exfiltrate a student's data | Admin only, step-up, audited, rate-limited (`export`), never from a support session, download creator-only + signed 5-min URL | `tests/services/privacy.test.ts`, download route rule |
| T/R | Erasure used to destroy evidence | Erasure keeps financial/academic records (anonymized), needs typed student code + reason, blocked with active enrollments, audit entry kept (append-only) | privacy tests |
| I | Retention sweep wipes the wrong students | Strict predicate (created & last activity ≥ 5 y, no ACTIVE/recent enrollment, no recent login), bounded per run, audited as system | retention test |
| D/T | Writes during maintenance corrupt a migration | Read-only windows reject every Server Action / mutating route (503 `maintenance`); banner 48 h ahead | `tests/services/hardening.test.ts` |
| R | Attacks go unnoticed | Alert rules (failed logins/tenant, denials/user, large exports, impersonation) → security log + admin notification; CSP violation reports | hardening tests, `ops/INCIDENT.md` |
| I | Error tracking leaks PII | `ErrorReporter` sends type/message/stack only, messages scrubbed (email/phone/national ID), no bodies/cookies/headers | `tests/security.test.ts` scrubText |
| E | Malware upload served to other users | ClamAV adapter, fail-closed | fake-clamd test; production host = launch item G3 |
| S | Weak/overlong passwords, shoulder-surfing | 128-char cap (also bounds argon2 cost), show/hide toggle, live strength meter, credential-change notifications | security tests |
| — | Isolation only proven on toy data | RLS-only check on the production-like dataset: 3 academies × 69 tables × 230k rows, re-homing + foreign inserts rejected | `ops/isolation-checks.log` |
| — | Backups that don't restore | DR drill: full restore + serve + per-tenant restore | `ops/restore-tests.log`, `ops/DR.md` |

**Residual (launch blockers):**
- Production SMS provider (G1).
- Log drain with retention (G2).
- clamd host (G3).
- Daily encrypted cross-region dump to region B (docs/14 §4). Neon PITR is the only backup today.
- Staging environment for the external pentest and the 5k-VU k6 peak.
