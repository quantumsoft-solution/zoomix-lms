# OWASP ASVS 4.0.3 — Level 2 checklist (ZOOMIX Academy LMS)

Status: **Pass** = implemented with evidence · **N/A** = the feature does not exist in this system · **Gap** = not
met yet (owner + plan in the "Open items" table) · **Ops** = met by the hosting platform or a launch/ops procedure.
Evidence paths are relative to the repo root. Reviewed 2026-11-30 (Phase 6). Re-review on every major release.

Stack recap: Next.js 15 (RSC + Server Actions + route handlers) on Vercel · Prisma 6 → PostgreSQL 16 (Neon) with
FORCE RLS · own DB-session auth (D2) · storage S3-compatible or DB driver (D45) · pg-boss jobs.

## Summary
| Chapter | Pass | N/A | Gap | Ops |
|---|---|---|---|---|
| V1 Architecture | 36 | 3 | 0 | 2 |
| V2 Authentication | 47 | 10 | 1 | 1 |
| V3 Sessions | 15 | 4 | 0 | 0 |
| V4 Access control | 9 | 0 | 0 | 0 |
| V5 Validation & encoding | 26 | 4 | 0 | 0 |
| V6 Cryptography | 11 | 2 | 0 | 1 |
| V7 Errors & logging | 10 | 0 | 1 | 1 |
| V8 Data protection | 15 | 0 | 0 | 0 |
| V9 Communications | 4 | 0 | 0 | 3 |
| V10 Malicious code | 4 | 1 | 0 | 0 |
| V11 Business logic | 5 | 0 | 0 | 0 |
| V12 Files & resources | 12 | 1 | 1 | 0 |
| V13 API & web services | 7 | 4 | 0 | 0 |
| V14 Configuration | 20 | 1 | 0 | 2 |

**Open items (must close before launch, see bottom):** G1 SMS provider (V2.7.x delivery), G2 central log retention / log drain (V7.3.3), G3 antivirus engine in production (V12.4.2).

---

## V1 Architecture, design and threat modeling
| ID | Requirement (short) | Status | Evidence |
|---|---|---|---|
| 1.1.1 | Secure SDLC | Pass | phase plan + Security/Scalability/Reliability gates per phase (`docs/10`, `PROGRESS.md`) |
| 1.1.2 | Threat modeling per design change | Pass | `docs/security/threat-model.md` (STRIDE section per phase) |
| 1.1.3 | Security constraints in user stories | Pass | `docs/05` acceptance criteria (scope, audit, SoD) |
| 1.1.4 | Trust boundaries documented | Pass | `docs/08`, `docs/15` (tenant / platform / public), threat model |
| 1.1.5 | High-level architecture analysis | Pass | `docs/08-tech-architecture.md` |
| 1.1.6 | Centralized, vetted security controls | Pass | `src/server/core/action.ts` (`defineAction`), `src/server/core/route.ts` (`guardedRoute`), `src/server/auth/scope.ts`, `check-guards` lint |
| 1.1.7 | Secure coding checklist available | Pass | `CLAUDE.md` non-negotiables, `docs/12` |
| 1.2.1 | Unique low-privilege OS/service accounts | Pass/Ops | app DB role `zoomix_app` NOSUPERUSER NOBYPASSRLS; Vercel functions isolated |
| 1.2.2 | Communications between components authenticated | Pass | DB via credentials + TLS; cron via `CRON_SECRET`; S3 signed requests |
| 1.2.3 | Single vetted authentication mechanism | Pass | `src/server/services/auth.ts` only (D2) |
| 1.2.4 | All auth pathways equally strong | Pass | password + mandatory TOTP for Admin/Manager on every path; reset → sessions revoked; support entry = single-use code after platform TOTP |
| 1.4.1 | Access control enforced at trusted service layer | Pass | `assertCan` + `scopeWhere` in services; RLS in DB |
| 1.4.4 | Single well-vetted access control mechanism | Pass | `src/server/auth/permissions.ts` (matrix from docs/02), `tests/permissions.test.ts` |
| 1.4.5 | Attribute/feature-based access | Pass | role × module × action + scope (ALL/BRANCH/SUPERVISED/OWN_GROUPS/SELF) |
| 1.5.1 | Input/output requirements defined | Pass | zod schemas `src/lib/validators/*`, docs/12 §3 |
| 1.5.2 | No untrusted serialization | Pass | JSON only; no deserialization of objects/classes |
| 1.5.3 | Input validation on trusted layer | Pass | zod in `defineAction` / route handlers (server) |
| 1.5.4 | Output encoding near interpreter | Pass | React escaping; Excel `safeCell`; Prisma parameterization |
| 1.6.1 | Explicit key management policy | Pass | `FIELD_ENC_KEYS` keyring (kid), `ops/INCIDENT.md` rotation, D-notes |
| 1.6.2 | Consumers of crypto protect key material | Pass | keys only in env (Vercel encrypted env), never logged (logger redaction) |
| 1.6.3 | No hard-coded keys/passwords | Pass | gitleaks clean; `.env.example` placeholders only |
| 1.6.4 | Symmetric keys not used as long-term secrets in clients | Pass | no keys in client bundles |
| 1.7.1 | Common logging format | Pass | `src/server/observability/logger.ts` (JSON lines, requestId/academyId/userId) |
| 1.7.2 | Logs sent to a remote system | Ops | Vercel log ingestion; log drain → G2 |
| 1.8.1 | Sensitive data identified and classified | Pass | docs/12 §4, privacy notice `/privacy` (categories + purposes) |
| 1.8.2 | Protection levels per data class | Pass | field encryption (national ID, TOTP), masking, scope rules |
| 1.9.1 | Encrypted communications between components | Pass/Ops | HTTPS (Vercel), TLS to Neon (enforced by provider), S3 HTTPS |
| 1.9.2 | Components verify each other's certificates | Ops | Node TLS defaults (verify on); Neon/S3 public CAs |
| 1.10.1 | Source control with check-in auth / history | Pass | private GitHub repo, PR flow for company site |
| 1.11.1 | Business logic flows documented | Pass | `docs/03-user-journeys.md`, state machines `src/server/state/machines.ts` |
| 1.11.2 | High-value flows thread-safe | Pass | row locks for receipt/cert/student sequences, seat counting `FOR UPDATE`, idempotency keys |
| 1.12.2 | Uploaded files served safely | Pass | signed URLs ≤ 5 min, `Content-Disposition: attachment`, separate key space |
| 1.14.1 | Segregation of components by trust | Pass | platform console host vs tenant hosts (docs/15 §5); public routes isolated in `(public)` |
| 1.14.2 | Binary signatures / trusted sources | N/A | no binary distribution |
| 1.14.3 | Build pipeline warns on outdated/insecure components | Pass | `pnpm audit` in CI (`.github/workflows/ci.yml`) |
| 1.14.4 | Build pipeline automated, repeatable deploy | Pass | CI + `vercel-build` (`prisma migrate deploy && next build`), `ops/DEPLOY.md` |
| 1.14.5 | Sandboxed / isolated deployments | Pass/Ops | Vercel functions; per-tenant RLS |
| 1.14.6 | No unsupported/insecure client tech (Flash, etc.) | Pass | none |
| 1.2.x/1.4.2–3 | (L3-only / superseded) | N/A | — |

## V2 Authentication
| ID | Requirement (short) | Status | Evidence |
|---|---|---|---|
| 2.1.1 | Passwords ≥ 12 chars (ASVS) / policy | Pass* | policy ≥ 10 + letters & digits + breached list (docs/12 §2.1, owner decision); NIST-aligned; *documented deviation from 12 (see Accepted deviations) |
| 2.1.2 | ≥ 64 chars allowed, > 128 denied | Pass | `passwordPolicyErrors` (`tooLong`), login zod max 128; `tests/security.test.ts` "V2.1.2" |
| 2.1.3 | No truncation | Pass | argon2 over full string |
| 2.1.4 | Any printable Unicode allowed | Pass | no charset restriction; Arabic letters count |
| 2.1.5 | Users can change their password | Pass | `/change-password`, `changePassword()` |
| 2.1.6 | Change requires current password | Pass | `changePassword` verifies `current` |
| 2.1.7 | Breached-password check | Pass | `src/server/security/breached.ts` (local list + HIBP k-anonymity) |
| 2.1.8 | Strength meter | Pass | live meter + rule checklist on change/reset forms (`PasswordInput meter`, Phase 6); server policy authoritative |
| 2.1.9 | No composition rules beyond length | Pass* | letters+digits rule (owner policy, docs/12) — accepted deviation |
| 2.1.10 | No periodic rotation | Pass | none |
| 2.1.11 | Paste / password managers allowed | Pass | no paste blocking; `autocomplete` attributes |
| 2.1.12 | Show/hide password | Pass | `src/components/ui/password-input.tsx` (Phase 6) |
| 2.2.1 | Anti-automation (rate limit, lockout) | Pass | `RATE.loginIp/loginAccount`, progressive delay, lockout 5 → 15 min; `tests/auth.test.ts` |
| 2.2.2 | Weak authenticators (SMS) only secondary | Pass | SMS OTP only for phone verification / reset fallback, never as 2FA |
| 2.2.3 | Notify after credential changes | Pass | `notifyCredentialChange` (password change/reset, 2FA enable), admin 2FA reset notifies (Phase 6) |
| 2.2.4–2.2.7 | Phishing-resistant / L3 | N/A | L3 |
| 2.3.1 | Initial passwords/activation random, short-lived | Pass | invite = reset token (single-use, 30 min) |
| 2.3.2 | Enrollment of U2F/FIDO | N/A | TOTP chosen (docs/12 §2.4) |
| 2.3.3 | Renewal instructions for time-bound authenticators | N/A | — |
| 2.4.1 | Approved one-way KDF (argon2id) | Pass | `src/server/auth/password.ts` (`@node-rs/argon2`, m=19456, t=2, p=1) |
| 2.4.2 | Salt ≥ 32 bits, unique | Pass | argon2 random 16-byte salt per hash |
| 2.4.3–2.4.4 | PBKDF2 / bcrypt parameters | N/A | argon2id only |
| 2.4.5 | Additional iteration with secret salt | N/A | L3-ish; not used (documented) |
| 2.5.1 | Activation/recovery secret not sent in clear | Pass | links carry a random token only; no passwords mailed |
| 2.5.2 | No password hints / KBA | Pass | none |
| 2.5.3 | Recovery does not reveal current password | Pass | reset sets a new one |
| 2.5.4 | No shared/default accounts | Pass | demo accounts flagged `isDemo`, prod demo uses a secret password (memory: prod seed) |
| 2.5.5 | Notify when an authentication factor changes | Pass | see 2.2.3 |
| 2.5.6 | Forgotten-password flow uses secure recovery | Pass | single-use hashed token, 30 min, sessions revoked; same response for unknown identifiers |
| 2.5.7 | OTP/MFA loss recovery | Pass | 10 argon2-hashed recovery codes; Admin 2FA reset with step-up + audit |
| 2.6.1 | Look-up secrets single use | Pass | recovery codes deleted after use |
| 2.6.2 | Look-up secrets: 112 bits, or salted + approved hash | Pass | ~49 bits (10 chars, 31-symbol alphabet) **salted + argon2id-hashed** (allowed by 2.6.2) + login rate limits |
| 2.6.3 | Look-up secrets not predictable | Pass | CSPRNG |
| 2.7.1 | Clear-text SMS not default for MFA | Pass | SMS not an MFA factor |
| 2.7.2 | OOB code expires (10 min) | Pass | phone OTP 5 min |
| 2.7.3 | OOB code single use | Pass | `verification.ts` marks used |
| 2.7.4 | OOB channel secure | Gap | **G1** production SMS provider not yet configured (console driver) |
| 2.7.5 | OOB code stored hashed | Pass | HMAC-SHA256 |
| 2.7.6 | OOB code ≥ 20 bits, CSPRNG | Pass | 6 digits CSPRNG + 5 attempts + send limits |
| 2.8.1 | Time-based OTP has a lifetime | Pass | 30 s step, ±1 |
| 2.8.2 | OTP seeds protected | Pass | AES-256-GCM (`totpSecretEnc`) |
| 2.8.3 | Approved crypto for OTP | Pass | RFC 6238 HMAC-SHA1 (`src/server/security/totp.ts`, RFC vectors in tests) |
| 2.8.4 | OTP usable once | Pass | `totpLastStep` strictly increasing |
| 2.8.5 | Replay attempts logged | Pass | `auth.2fa_failed` security log |
| 2.8.6 | Lost device can be revoked | Pass | Admin 2FA reset (step-up, audited, sessions revoked) |
| 2.8.7 | Biometrics secondary | N/A | none |
| 2.9.x | Cryptographic software/hardware verifiers | N/A | not used |
| 2.10.1 | Intra-service secrets not hard-coded | Pass | env only |
| 2.10.2 | Service accounts not default credentials | Pass | prod DB roles created with generated passwords (Neon) |
| 2.10.3 | Passwords stored with protection | Pass/Ops | Vercel encrypted env vars |
| 2.10.4 | Secrets not in source | Pass | gitleaks (CI + opt-in pre-commit `.githooks/pre-commit`) |
| 2.1.x (platform) | Same policy for PLATFORM_ADMIN | Pass | platform auth uses the same hash/TOTP; TOTP mandatory |

## V3 Session management
| ID | Requirement (short) | Status | Evidence |
|---|---|---|---|
| 3.1.1 | No session tokens in URLs | Pass | cookie only; support handoff code is single-use and exchanged immediately (2 min) |
| 3.2.1 | New token on authentication | Pass | `rotate()` on login, 2FA, step-up, privilege change |
| 3.2.2 | ≥ 64 bits entropy | Pass | 256-bit random token |
| 3.2.3 | Stored in browser securely | Pass | `httpOnly; Secure; SameSite=Lax; __Host-` prefix in production |
| 3.2.4 | CSPRNG tokens | Pass | `newToken()` (crypto.randomBytes) |
| 3.3.1 | Logout invalidates | Pass | session row deleted |
| 3.3.2 | Idle / absolute timeout | Pass | idle 30 min (setting), absolute 12 h (`auth.ts`) |
| 3.3.3 | Terminate other sessions after password change | Pass | `revokeUserSessions` on change/reset |
| 3.3.4 | View & log out active sessions | Pass | Profile → sessions card, "log out other devices" |
| 3.4.1 | Cookie Secure | Pass | `secure` in production |
| 3.4.2 | Cookie HttpOnly | Pass | yes |
| 3.4.3 | Cookie SameSite | Pass | Lax |
| 3.4.4 | `__Host-` prefix | Pass | production cookie name |
| 3.4.5 | Path set correctly (shared domain) | Pass | host-only cookie, `Path=/` |
| 3.5.1–3.5.3 | Token-based (JWT/OAuth) sessions | N/A | opaque DB sessions only |
| 3.6.x | Federated re-auth | N/A | — |
| 3.7.1 | Re-auth before sensitive actions | Pass | step-up (`defineAction({ stepUp: true })`): privileges, voids, exports, revoke, settings, DSR, support sessions |
| 3.x tenant | Session bound to one academy | Pass | `tests/tenancy/isolation.test.ts` "token minted on A rejected on B", e2e |

## V4 Access control
| ID | Requirement (short) | Status | Evidence |
|---|---|---|---|
| 4.1.1 | Enforced on trusted server | Pass | services + RLS; UI hiding is UX only |
| 4.1.2 | Attributes not client-manipulable | Pass | role/branch/academy from DB session (AC-2) |
| 4.1.3 | Least privilege | Pass | matrix docs/02; receptionist zero academic access (crawler tests) |
| 4.1.5 | Fail securely | Pass | NotFound/Forbidden mapping, deny by default, `check-guards` |
| 4.2.1 | IDOR protection | Pass | scoped lookups → 404; `tests/authz/*`, migration/privacy cross-tenant tests |
| 4.2.2 | CSRF protection | Pass | Server Actions origin check + SameSite=Lax; `guardedRoute` Origin/Host check; e2e "cross-origin Server Action aborted" |
| 4.3.1 | Admin interfaces with MFA | Pass | Admin/Manager TOTP mandatory; console on platform host with TOTP |
| 4.3.2 | Directory browsing disabled / no metadata | Pass | no static listing; `.git` not deployed |
| 4.3.3 | Additional authorization for lower-value → high-value | Pass | step-up + SoD (`assertNotSelfApproval`), maker ≠ checker |

## V5 Validation, sanitization and encoding
| ID | Requirement (short) | Status | Evidence |
|---|---|---|---|
| 5.1.1 | HTTP parameter pollution | Pass | zod single-value schemas; Next parses form data |
| 5.1.2 | Mass assignment protection | Pass | zod strips unknown keys; explicit `data:` objects |
| 5.1.3 | Positive validation | Pass | zod allowlists (enums, regexes, max lengths) |
| 5.1.4 | Structured data strongly typed | Pass | zod + TypeScript |
| 5.1.5 | URL redirects allowlisted | Pass | `safeNext` (`/(ar|en)/app/...` only) |
| 5.2.1 | Untrusted HTML sanitized | N/A | no rich-text input (plain text everywhere) |
| 5.2.2 | Unstructured data sanitized | Pass | length caps, React escaping |
| 5.2.3 | Email injection | Pass | nodemailer with fixed headers; addresses validated |
| 5.2.4 | No eval/dynamic code | Pass | eslint-plugin-security `detect-eval-with-expression` error |
| 5.2.5 | Template injection | Pass | no server templates from user input |
| 5.2.6 | SSRF | Pass | no user-supplied URL fetching (meeting links stored, never fetched) |
| 5.2.7 | SVG sanitized | Pass | SVG uploads not allowed; QR SVG generated server-side |
| 5.2.8 | Scriptable template content | N/A | — |
| 5.3.1 | Context-aware output encoding | Pass | React; JSON responses |
| 5.3.2 | Unicode-preserving encoding | Pass | UTF-8 throughout (Arabic) |
| 5.3.3 | XSS protection | Pass | React escaping + nonce CSP `strict-dynamic`; `dangerouslySetInnerHTML` only for server-generated QR SVG |
| 5.3.4 | SQL injection | Pass | Prisma parameterized; raw only tagged templates; `$queryRawUnsafe` only in ops scripts with quoted identifiers |
| 5.3.5 | No string-built queries | Pass | Semgrep + lint |
| 5.3.6 | JSON injection | Pass | `JSON.stringify` only |
| 5.3.7 | LDAP injection | N/A | none |
| 5.3.8 | OS command injection | Pass | no `child_process` in app (`detect-child-process` error) |
| 5.3.9 | LFI/RFI | Pass | no dynamic file paths; storage keys random & tenant-prefixed (`assertTenantKey`) |
| 5.3.10 | XPath / CSV-Excel injection | Pass | `safeCell` on export, formula cells rejected on import (`src/server/excel/sheet.ts`) |
| 5.4.1–5.4.3 | Memory safety | N/A | managed runtime (Node/TS) |
| 5.5.1 | Serialized objects integrity | Pass | no object deserialization |
| 5.5.2 | XML parsers XXE-safe | Pass | xlsx via exceljs (no external entities) |
| 5.5.3 | Deserialization of untrusted data | Pass | JSON.parse only into validated schemas |
| 5.5.4 | JSON.parse not eval | Pass | yes |

## V6 Stored cryptography
| ID | Requirement (short) | Status | Evidence |
|---|---|---|---|
| 6.1.1 | Regulated private data encrypted at rest | Pass | national ID AES-256-GCM; DB disk encryption (Neon) |
| 6.1.2 | Health data | N/A | none collected |
| 6.1.3 | Financial data | Pass/Ops | amounts only (no card data); provider at-rest encryption |
| 6.2.1 | Crypto modules fail securely | Pass | GCM auth tag verified (`tests/security.test.ts` tamper) |
| 6.2.2 | Industry-proven crypto | Pass | Node `crypto` (AES-GCM, HMAC-SHA256), argon2 |
| 6.2.3 | Correct IV/mode/padding | Pass | random 12-byte IV per record |
| 6.2.4 | Algorithms replaceable | Pass | keyring `kid` prefix, re-encrypt job path (INCIDENT.md) |
| 6.2.5 | No insecure algorithms | Pass | no MD5/DES/ECB; SHA-1 only inside RFC TOTP |
| 6.2.6 | Nonces unique | Pass | random IV per encryption |
| 6.3.1 | CSPRNG for random values | Pass | `crypto.randomBytes`/`randomUUID` |
| 6.3.2 | GUIDs v4 | Pass | cuid/UUIDv4 identifiers (not used as secrets) |
| 6.4.1 | Secrets management solution | Ops | Vercel encrypted environment variables (production scope only) |
| 6.4.2 | Key material not exposed | Pass | keys never leave the server; logger redaction |

## V7 Error handling and logging
| ID | Requirement (short) | Status | Evidence |
|---|---|---|---|
| 7.1.1 | No credentials/session tokens in logs | Pass | logger `REDACT` keys; tokens never logged |
| 7.1.2 | No other sensitive data in logs | Pass | redaction + `scrubText` (emails, phones, national IDs) for errors |
| 7.1.3 | Security events logged | Pass | `log.security(...)` failed logins, lockouts, 2FA failures, denials, exports, impersonation, CSP violations |
| 7.1.4 | Event metadata for investigation | Pass | requestId, academyId, userId, IP (rate-limit keys), audit before/after/reason |
| 7.2.1 | Authentication decisions logged | Pass | `auth.*` events + audit (lockout, password change) |
| 7.2.2 | Access control failures logged | Pass | `authz.denied` / `authz.not_found` + alert counter |
| 7.3.1 | Log injection protection | Pass | JSON structured lines (no raw concatenation) |
| 7.3.3 | Logs protected from tampering/deletion | Gap | AuditLog append-only (trigger + grants) ✔; platform logs → **G2** log drain with retention |
| 7.3.4 | Time sources synchronized (UTC) | Pass/Ops | UTC timestamps; provider NTP |
| 7.4.1 | Generic error with correlation ID | Pass | branded error page shows digest; API returns `{ error, ref }`; `X-Request-Id` |
| 7.4.2 | Exception handling everywhere | Pass | `defineAction`/`guardedRoute`/job drain catch + `reportError` |
| 7.4.3 | Last-resort error handler | Pass | `src/app/[locale]/error.tsx`, `src/app/not-found.tsx`, `ErrorReporter` (`src/server/observability/errors.ts`) |

## V8 Data protection
| ID | Requirement (short) | Status | Evidence |
|---|---|---|---|
| 8.1.1 | Sensitive data not cached in shared caches | Pass | dynamic pages `Cache-Control: private, no-store`; job/API `no-store` |
| 8.1.2 | Server-side cached data protected | Pass | per-academy cache keys (docs/13), maintenance cache holds no PII |
| 8.1.3 | Minimal parameters | Pass | zod-stripped inputs |
| 8.1.4 | Abnormal request volume detection | Pass | rate limits + alert rules (`src/server/security/alerts.ts`) |
| 8.2.1 | Anti-caching headers for sensitive data | Pass | as 8.1.1 |
| 8.2.2 | No sensitive data in browser storage | Pass | only per-device UI prefs (theme, attendance offline queue holds marks, no PII) |
| 8.2.3 | Client storage cleared on logout | Pass* | session cookie removed; the attendance offline queue (ids + statuses only, no names/PII) survives logout **by design** so marks are never lost (docs/14 §3) — accepted deviation |
| 8.3.1 | Sensitive data in body/headers, not URL | Pass | POST/Server Actions; tokens in body; search params hold filters only |
| 8.3.2 | Users can export/delete their data | Pass | PDPL DSR: export ZIP + erasure (`src/server/services/privacy.ts`, `tests/services/privacy.test.ts`) |
| 8.3.3 | Clear language on collection/use + consent | Pass | `/privacy` notice (versioned); consent on public form + wizard, guardian < 18 (D61) |
| 8.3.4 | Sensitive data identified + policy | Pass | docs/12 §4, privacy notice |
| 8.3.5 | Access to sensitive data audited | Pass | audit on exports, DSR, privileged reads (support sessions log each page) |
| 8.3.6 | Sensitive info cleared from memory | Pass* | managed runtime; no long-lived secrets in memory beyond keyring |
| 8.3.7 | Encrypted sensitive data | Pass | see V6 |
| 8.3.8 | Retention / deletion schedule | Pass | retention sweep (5 y students, 90 d attempts), purge after 30 d grace (tenant) |

## V9 Communications
| ID | Requirement (short) | Status | Evidence |
|---|---|---|---|
| 9.1.1 | TLS for all client connectivity | Pass/Ops | HTTPS only on Vercel + HSTS preload header |
| 9.1.2 | Strong cipher suites | Ops | Vercel edge TLS (TLS 1.2/1.3) |
| 9.1.3 | Old TLS disabled | Ops | Vercel edge |
| 9.2.1 | Server-to-server TLS with trusted certs | Pass | Neon (TLS enforced), S3 HTTPS, SMTP STARTTLS when configured |
| 9.2.2 | Encrypted outbound connections | Pass | HIBP, Sentry (HTTPS) |
| 9.2.3 | Authenticated external connections | Pass | DB/S3/SMTP credentials |
| 9.2.4 | Revocation checking | Ops | Node/provider defaults |

## V10 Malicious code
| ID | Requirement (short) | Status | Evidence |
|---|---|---|---|
| 10.2.1 | No phone-home / data collection | Pass | no third-party scripts or analytics |
| 10.2.2 | No unexpected permissions | Pass | Permissions-Policy denies camera/mic/geo |
| 10.3.1 | Auto-update integrity | N/A | no client auto-update |
| 10.3.2 | Integrity protections (SRI) | Pass | no third-party scripts; self-hosted fonts; lockfile |
| 10.3.3 | Subdomain takeover | Pass | single tenant domain via rewrite; tenant hosts resolved from the DB; custom domains can be set only from the platform console (no self-service) |

## V11 Business logic
| ID | Requirement (short) | Status | Evidence |
|---|---|---|---|
| 11.1.1 | Sequential step order enforced | Pass | state machines + `assertTransition` |
| 11.1.2 | Realistic human timing | Pass | rate limits, progressive delay, honeypot |
| 11.1.3 | Business limits enforced | Pass | capacity, discount approval thresholds, payment ≤ remaining |
| 11.1.4 | Anti-automation on high-value flows | Pass | export/upload/impersonation/public form limits |
| 11.1.5 | Business-logic abuse alerting | Pass | alert rules (denials, failed logins, large exports, impersonation) |

## V12 Files and resources
| ID | Requirement (short) | Status | Evidence |
|---|---|---|---|
| 12.1.1 | Max file size | Pass | `maxUploadBytes` (200 MB S3 / 4 MB DB driver), import 5 MB |
| 12.1.2 | Compressed files checked (zip bombs) | Pass | xlsx row caps; ZIP uploads stored, never extracted server-side |
| 12.1.3 | Per-user quota | Pass | storage quota per academy (plan) + upload rate limit |
| 12.2.1 | Files validated by content | Pass | magic bytes (`file-type`) must match extension |
| 12.3.1 | No user-submitted filename in paths | Pass | random keys; name kept as metadata only |
| 12.3.2 | Filename metadata sanitized | Pass | `validateAndStore` name sanitization |
| 12.3.3 | No RFI/SSRF from file metadata | Pass | — |
| 12.3.4 | Reflected file download | Pass | `Content-Disposition: attachment` with sanitized filename |
| 12.3.5 | No OS commands with filenames | Pass | none |
| 12.3.6 | No inclusion of untrusted files | Pass | none |
| 12.4.1 | Files stored outside webroot | Pass | S3/DB, signed URLs only |
| 12.4.2 | Untrusted files scanned by AV | Gap | ClamAV INSTREAM adapter, fail-closed (`src/server/storage/clamav.ts`, tested) — **G3** needs a clamd host in production |
| 12.5.1 | Only allowed file types served | Pass | allowlist per purpose |
| 12.5.2 | Direct requests to uploaded files never execute | Pass | served from storage as attachments |
| 12.6.1 | SSRF allowlist for server fetches | N/A | server never fetches user URLs |

## V13 API and web services
| ID | Requirement (short) | Status | Evidence |
|---|---|---|---|
| 13.1.1 | Same encoding/parsers across components | Pass | UTF-8 JSON |
| 13.1.3 | No sensitive data in API URLs | Pass | ids only |
| 13.1.4 | Authorization at URI and resource level | Pass | `guardedRoute` + scoped lookups |
| 13.1.5 | Requests with unexpected content types rejected | Pass | routes parse expected bodies; zod |
| 13.2.1 | Only intended HTTP methods | Pass | Next route handlers export explicit methods (others → 405) |
| 13.2.2 | JSON schema validation | Pass | zod |
| 13.2.3 | RESTful CSRF protection | Pass | Origin/Host check on mutating route handlers |
| 13.2.5 | Content-Type validation | Pass | as 13.1.5 |
| 13.2.6 | Message headers/payload trusted | Pass | server-derived identity |
| 13.3.x | SOAP | N/A | — |
| 13.4.x | GraphQL | N/A | — |
| 13.x | Server Actions | Pass | all via `defineAction` (tenant → session → assertCan → zod → step-up) |

## V14 Configuration
| ID | Requirement (short) | Status | Evidence |
|---|---|---|---|
| 14.1.1 | Repeatable, automated build/deploy | Pass | CI + Vercel build (`ops/DEPLOY.md`) |
| 14.1.2 | Compiler/build hardening | Pass | TypeScript strict, production build |
| 14.1.3 | Server configuration hardened | Ops | Vercel managed runtime |
| 14.1.4 | Redeploy quickly | Pass | `ops/ROLLBACK.md` (promote previous deployment) |
| 14.1.5 | Config integrity verifiable | Pass | env validated by zod at boot (`src/server/env.ts`) |
| 14.2.1 | Components up to date | Pass | `pnpm audit` CI gate, lockfile |
| 14.2.2 | Unneeded features removed | Pass | `poweredByHeader: false`; dev routes gated (`src/app/[locale]/dev` not in production nav) |
| 14.2.3 | Third-party assets with SRI | Pass | none loaded |
| 14.2.5 | Inventory of components (SBOM) | Pass | `pnpm-lock.yaml`; `pnpm licenses list` on demand |
| 14.2.6 | Attack surface reduced (sandboxing) | Pass | serverless, least-privilege DB role |
| 14.3.2 | Debug modes off in production | Pass | NODE_ENV=production; no stack traces to clients |
| 14.3.3 | No version disclosure headers | Pass | no `X-Powered-By` (e2e header test) |
| 14.4.1 | Content-Type with charset | Pass | Next defaults |
| 14.4.2 | API responses `Content-Disposition` for downloads | Pass | file routes |
| 14.4.3 | CSP | Pass | nonce + `strict-dynamic`, `object-src 'none'`, `frame-ancestors 'none'`, `report-uri /api/csp-report` (enforced, violations logged) |
| 14.4.4 | `X-Content-Type-Options: nosniff` | Pass | `next.config.ts` |
| 14.4.5 | HSTS | Pass | 2 y + includeSubDomains + preload (production) |
| 14.4.6 | Referrer-Policy | Pass | `strict-origin-when-cross-origin` |
| 14.4.7 | Framing restricted | Pass | `frame-ancestors 'none'` + `X-Frame-Options: DENY` |
| 14.5.1 | Only required HTTP methods accepted | Pass | see 13.2.1 |
| 14.5.2 | Origin header not used for authZ | Pass | origin only for CSRF; identity from session |
| 14.5.3 | CORS allowlist | Pass | no `Access-Control-Allow-*` headers (same-origin only) |
| 14.5.4 | Proxy-added headers authenticated | Pass | client-supplied `x-nonce`/`x-request-id`/`x-pathname` overwritten in middleware; IP taken from the platform-set `x-forwarded-for` |

---

## Open items (launch blockers)
| # | ASVS | Item | Plan | Owner |
|---|---|---|---|---|
| G1 | 2.7.4 | Production SMS provider for phone OTP (console driver today) | Configure a provider behind `MessagingChannel` (breaker + timeout exist), per-academy credentials encrypted (§4.3) | Ops + academy |
| G2 | 7.3.3 / 1.7.2 | Central log retention + tamper protection for application logs | Vercel Log Drain → managed log store (≥ 90 d security events, alert rules from docs/12 §6) | Ops |
| G3 | 12.4.2 | Antivirus engine in production | Run clamd (managed container) and set `CLAMAV_HOST`; adapter is fail-closed | Ops |

## DAST evidence (Phase 6)
OWASP ZAP full active scan, authenticated (Admin), against the production build on a restored copy of the production-like dataset:
- **Rules run:** 22, including SQLi (+ timing), XSS reflected/persistent, path traversal/RFI, SSI, RCE/ShellShock and source disclosure.
- **Fixed:** NUL bytes in input caused DB 500 errors → now rejected (V5.1.3/V7.4.1).
- **Accepted:** 10055, 10202 and 10062 (a false positive), with justification in `ops/zap-baseline.conf`.

## Accepted deviations
| ASVS | Deviation | Rationale |
|---|---|---|
| 2.1.1 | Minimum 10 characters (ASVS: 12) | Owner policy in docs/12; compensated by breached-password check, lockout, and **mandatory TOTP for Admin/Manager/Platform**. Revisit after pentest. |
| 2.1.9 | "letters + digits" rule | Owner policy; low impact, documented. |
| 8.2.3 | Attendance offline queue kept after logout | Holds enrollment ids + statuses only; clearing it would silently lose marks taken offline. |
| CSP `style-src 'unsafe-inline'` | Needed by React style attributes / next/font | No user-controlled CSS; ZAP 10055 accepted with justification in `ops/zap-baseline.conf`. |
