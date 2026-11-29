# 12 — Security Standard

**Baseline:** OWASP ASVS 4.0.3 **Level 2**, covering the OWASP Top 10 (2021). Requirement IDs (`V4.1.1` …) are
cited so each rule can be traced to `docs/security/ASVS-L2-checklist.md` in the final phase.
These rules apply to **every** phase, module and change. A phase is not done until the **Security Gate** (§10)
passes.

Stack the rules are written for: Next.js 15 (App Router, Server Actions, route handlers), Prisma 6 +
PostgreSQL 16 (with Row-Level Security), our own DB-session auth layer (Auth.js was evaluated and rejected,
see DECISIONS D2; every rule below is met by `src/server/auth/*`), S3-compatible storage, pg-boss.

---

## 1. Access control (ASVS V4, OWASP A01)
| # | Rule | ASVS |
|---|---|---|
| AC-1 | **Deny by default.** Every Server Action, route handler and server page calls `requireTenant()` → `requireUser()`/`assertCan(user, module, action)` → repository with `scopeWhere()`. No "internal" endpoint skips this. A lint check (`scripts/check-guards.mjs`) fails the build if a file under `src/app/**/actions.ts` or `route.ts` does not import the guard helpers. | V4.1.1, V4.1.3, V4.1.5 |
| AC-2 | **Authorization data comes only from the server.** Role, branch, academy and scope are read from the DB session, never from cookies, headers, hidden fields or the URL. | V4.1.2 |
| AC-3 | **IDOR protection.** Never trust a client-supplied ID. Every lookup by ID runs through a scoped repository (`findFirst({ where: { AND: [scopeWhere(...), { id }] } })`). Out of scope → **404** (no existence leak). Module visible but action denied → 403 (DECISIONS D3). | V4.2.1 |
| AC-4 | **Tenant isolation** is enforced in 3 layers (docs/15): repository injects `academyId`, PostgreSQL RLS, tenant-prefixed storage keys. | V4.1.3 |
| AC-5 | **Segregation of duties** in services, not UI: maker ≠ checker (`assertNotSelfApproval`), state machines are pure functions with tests (docs/02 §5). | V4.1.3, V1.4.4 |
| AC-6 | **Privilege changes** (role, branch, supervisor, active flag, 2FA reset) are audited with before/after/reason **and revoke all of that user's sessions** in the same transaction. | V4.3.3, V7.1.3 |
| AC-7 | **Step-up re-authentication** (§2.6) before: role/permission changes, voiding payments, approving certificates, any data export, settings changes, impersonation, tenant export/deletion. | V4.3.1 |
| AC-8 | Admin interfaces: platform console only on the platform host (docs/15 §5); academy admin screens require 2FA. | V4.3.1, V4.3.2 |

**Tests (mandatory, CI):**
- `tests/permissions.test.ts`: every cell of the docs/02 matrix (role × module × action).
- `tests/authz/idor.test.ts`: per role × endpoint × foreign ID (other academy, other branch, other group,
  other student). Expects 404.
- `tests/authz/receptionist-crawler.test.ts`: crawls every registered route handler and Server Action as a
  receptionist and asserts no response contains grades, exam content, submissions, content files, KPI or
  survey data.
- `tests/tenancy/*.test.ts` (docs/15 §9).

## 2. Authentication & identity (ASVS V2, V3, OWASP A07)
### 2.1 Passwords (V2.1, V2.4)
- **argon2id** (`m=19456 KiB, t=2, p=1`, OWASP 2023 profile) via `@node-rs/argon2`. No other hash is accepted.
- Policy: ≥ 10 chars, letters + digits, max 128, all Unicode printable allowed, paste allowed, no
  composition rules beyond that (V2.1.1–V2.1.9).
- **Breached-password check** (V2.1.7): local top-100k list (`src/server/auth/breached.txt.gz`) always, plus
  the HIBP k-anonymity range API (first 5 SHA-1 hex chars only) when `HIBP_ENABLED=true`, with a 2-second
  timeout. If HIBP fails, fall back to the local list (never block the user on a provider outage).
- **Lockout + progressive delay:** after the 3rd failure, each attempt waits `2^(n-3)` s (cap 8 s). At 5
  failures, lock for 15 min (settings). Locking is per account and does not reveal whether the account exists.
- **Generic errors:** the same message and similar timing (dummy argon2 verify) for unknown user, wrong
  password and inactive account on the login form (V2.2.1, V3.2.x). Lock state is shown only after a
  correct-password attempt on a locked account.

### 2.2 Phone OTP (V2.7)
- 6 digits from a CSPRNG, **5-min expiry**, **max 5 attempts** per code, single use, stored as
  `HMAC-SHA256(secret, code)`.
- Rate limit: 3 sends per phone per 15 min, 10 per IP per hour, plus per-tenant quota.
- Sent via the `MessagingChannel` interface (Console driver in dev). Used for phone verification at
  registration and as a fallback for password reset.

### 2.3 Email verification (V2.5)
- A signed, single-use link: random 32-byte token, stored hashed (SHA-256), 24 h expiry, bound to user and
  email. Changing the email re-triggers verification.

### 2.4 Two-factor authentication — TOTP (V2.8)
- RFC 6238 TOTP (SHA-1, 6 digits, 30 s, ±1 step), secret 20 random bytes, **encrypted at rest** (§4.3).
  Replay protection: the last used time-step is stored and must strictly increase.
- 10 one-time **recovery codes** (10 chars each), stored argon2id-hashed, shown once.
- **Mandatory** for `PLATFORM_ADMIN`, `ADMIN` and `MANAGER`: enrollment is forced at the next login, before
  any other screen. **Optional** for other roles; each academy can enforce it per role in Settings → Security.
- 2FA resets are done by an Admin (or the platform for an academy Admin), with step-up, audited, and revoke sessions.

### 2.5 Sessions (V3)
- Opaque 256-bit token in an `httpOnly; Secure; SameSite=Lax; Path=/` host-only cookie (`__Host-` prefix in
  production). Only `SHA-256(token)` is stored in the DB (`AuthSession`).
- **Bound to one academy:** `AuthSession.academyId` must equal the resolved tenant on every request, or the
  session is rejected (docs/15 §3).
- **Rotation:** a new token on login, on 2FA completion, on step-up and on privilege change. The old one is
  deleted.
- **Timeouts:** idle (setting, default 30 min) + absolute (12 h staff, 30 days student "remember me" off by
  default → 12 h).
- **Log out all devices** and an **active sessions list** (device, IP /24, last seen) in Profile & security.
- Password change or reset → all other sessions revoked.

### 2.6 Step-up re-authentication
- `requireStepUp(ctx, maxAgeSec = 300)` checks `AuthSession.stepUpAt`. If it's stale, the UI shows a modal
  that re-asks for the password (+ TOTP if enrolled). It's applied to the actions in AC-7.

### 2.7 Password reset (V2.5)
- Single-use random token, stored hashed, **30-min expiry**. All of the user's sessions are revoked on
  success. The response is the same whether or not the identifier exists. Rate-limited per IP and per identifier.

## 3. Input & output (ASVS V5, OWASP A03)
- **zod** validates every Server Action / route handler input on the server (shared schemas in
  `src/lib/validators`). Unknown keys are stripped. Max lengths are set on every string.
- **Prisma only.** `$queryRaw`/`$executeRaw` only as tagged templates. `$queryRawUnsafe` is banned (lint rule).
- **Rich text:** sanitized server-side with DOMPurify (jsdom) on write; rendered as sanitized HTML only.
- **React escaping** by default. `dangerouslySetInnerHTML` is allowed only with sanitized HTML (lint warning).
- **Excel/CSV injection** (V5.3.10): on export, cells starting with `= + - @ \t \r` get a `'` prefix. On import,
  formulas are rejected and cell values read as text.
- **Redirects:** only relative paths matching an allowlist (`/^\/(ar|en)\/app(\/|$)/`). No open redirects.
- **File uploads** (V12):
  - MIME allowlist per purpose (content: pdf, pptx, docx, xlsx, png, jpg, zip; submissions: plus txt).
  - **Magic-byte check** (`file-type`); the declared and sniffed types must match.
  - Size limits (settings; default 200 MB content, 25 MB submissions).
  - Random object keys `{academyId}/{purpose}/{cuid}`; the original filename is kept only as metadata.
  - Private bucket. Downloads go through **signed URLs ≤ 5 min** issued after a scope check, with
    `Content-Disposition: attachment`.
  - A `VirusScanner` interface (no-op by default, ClamAV adapter ready) runs before an item becomes visible.

## 4. Data protection (ASVS V6, V8, V9, OWASP A02)
### 4.1 In transit
- TLS 1.2+ only, HSTS (`max-age=63072000; includeSubDomains; preload`) in production. DB, S3 and SMTP over TLS.

### 4.2 At rest
- The provider handles disk encryption (managed Postgres, S3 SSE). Backups are encrypted (docs/14).

### 4.3 Field-level encryption
- **AES-256-GCM** with a per-record random IV.
- Keys: `FIELD_ENC_KEYS` (versioned keyring, `kid:base64` list), rotation by re-encrypt job.
- Applies to national ID, TOTP secrets and per-academy provider credentials (SMS/WhatsApp/SMTP).
- For lookup: national ID also stores an HMAC (`nationalIdHash`) for uniqueness/duplicate checks.

### 4.4 PII minimization
- Lists show masked phone/national ID (`010•••••678`) unless the role needs the full value.
- Logs never contain PII, passwords, tokens, OTPs or session IDs. The logger redacts keys by name.
- Error tracking scrubs request bodies.

### 4.5 Egypt PDPL (Law 151/2020)
- Documented purpose per data category; consent captured at registration (student/guardian for < 18).
- Retention: inactive students 5 years after last enrollment, then anonymized; audit 7 years; login attempts 90 days.
- **Data subject procedure:** export one student's data (JSON + files ZIP) and deletion/anonymization on
  request, both audited, both via Admin with step-up. Breach notification within 72 h per ops/INCIDENT.md.

## 5. Platform hardening (ASVS V14, OWASP A05)
- **Headers** from middleware on every response:
  - Strict **nonce-based CSP**: `default-src 'self'; script-src 'self' 'nonce-…' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`.
  - HSTS (production only), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.
  - `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `X-Frame-Options: DENY`,
    `Cross-Origin-Opener-Policy: same-origin`.
- **Rate limiting** (DB-backed sliding window today, Redis adapter behind the same interface), keyed per
  IP + per user + per tenant, on: login, OTP send/verify, reset, public registration form, verify page,
  uploads, exports, impersonation.
- **CSRF:** Server Actions (Next's built-in origin check) + SameSite=Lax. Route handlers that mutate check
  `Origin`/`Host` against the tenant host (`assertSameOrigin`).
- **Secrets:** env / secret manager only, validated with zod at boot (`src/server/env.ts`). `.env.example`
  is committed, never `.env`. **gitleaks** runs in pre-commit and CI.
- **DB least privilege:**
  - The app connects as `zoomix_app`: no superuser, `NOBYPASSRLS`, DML only.
  - `AuditLog` grants INSERT/SELECT only, plus an append-only trigger.
  - Migrations run as a separate owner role.
- **Errors:** no stack traces or Prisma messages to the client. Every response carries `X-Request-Id`
  (correlation ID), and every log line includes it with `academyId` and `userId`.
- **Dependencies:** pinned via the lockfile. Renovate/Dependabot weekly. CI blocks high/critical `pnpm audit`.

## 6. Security event logging & alerting (ASVS V7)
Logged as structured `security` events (and as AuditLog rows where they change data):
- failed logins, lockouts, OTP abuse (limit hit), 2FA failures;
- permission denials (403/404 from `assertCan`/scope), privilege changes;
- impersonation start/stop, mass exports, rate-limit hits, session revocations.

Alert rules: more than 20 failed logins/5 min per tenant, any impersonation, an export above 1,000 rows,
more than 50 permission denials/5 min per user.

## 7. Incident response
`ops/INCIDENT.md` covers: triage, **revoke sessions** (per user / tenant / global), **rotate secrets**
(session, field-encryption keyring, S3, SMTP), **isolate a tenant** (suspend academy), **restore a backup**
(docs/14), **notify affected users** and the regulator (PDPL 72 h), and a post-mortem template.

## 8. Security verification pipeline
| Check | Tool | When | Blocking |
|---|---|---|---|
| SAST | Semgrep (`p/owasp-top-ten`, `p/typescript`, `p/nextjs`, `p/secrets`) + `eslint-plugin-security` | every PR, phase end | ERROR findings |
| SCA | `pnpm audit --audit-level high` + Renovate | every PR | high/critical |
| Secrets | gitleaks (pre-commit + CI) | every commit/PR | any finding |
| DAST | OWASP ZAP baseline vs staging/prod build | phase end (CI nightly) | new medium+ |
| AuthZ | permission matrix + IDOR + receptionist crawler + tenant isolation suites | every PR | any failure |
| DAST full | ZAP active scan | final phase | all fixed or risk-accepted |
| Manual | ASVS L2 checklist + external pentest scope doc | final phase | — |

Run locally with `pnpm security` (runs Semgrep, gitleaks and ZAP via Docker; skips a tool if it's unavailable and says so).

## 9. Threat modeling
Each phase adds a STRIDE note in `docs/security/threat-model.md`: new assets/entry points, abuse cases,
mitigations, residual risk.

## 10. SECURITY GATE (every phase — results recorded in PROGRESS.md)
1. [ ] New endpoints use `requireTenant` + `assertCan` + `scopeWhere`, with cross-scope **and** cross-tenant tests.
2. [ ] Permission matrix, Receptionist crawler and tenant isolation tests are green.
3. [ ] zod validation on every new input; sensitive changes audited.
4. [ ] gitleaks, Semgrep and `pnpm audit` are clean (no high/critical).
5. [ ] ZAP baseline has no new medium+ alerts.
6. [ ] Headers, rate limits and step-up auth cover the new routes.
7. [ ] Threat-model note for the phase (STRIDE: what's new, abuse cases, mitigations).
