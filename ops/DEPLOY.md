# Deploy runbook (docs/08, docs/14) — Phase 6 final

## Environments
| Env | App | Database | Notes |
|---|---|---|---|
| Local dev | `pnpm dev` / `pnpm dev:all` (app + worker) | Docker `zoomix` | `ops/docker-compose.yml` (Postgres 16, S3-compatible, Mailpit) |
| Perf / staging-like | `pnpm build && DATABASE_URL=…/zoomix_perf pnpm start -p 3300` | Docker `zoomix_perf` | `pnpm db:perf:setup` — 3 academies × 5k students |
| Production | Vercel project `zoomix-lms` (region `iad1`), served at `https://quantumsoft.solutions/zoomix-lms` through a rewrite on the company site | Neon Postgres (same region) | `basePath=/zoomix-lms`, `SINGLE_TENANT_SLUG=zoomix` |

## Required environment (production)
All values live in the Vercel project (Production scope only) — never in git. See `.env.example` for the list:
`DATABASE_URL` (app role `zoomix_app`, NOBYPASSRLS) · `MIGRATE_DATABASE_URL` (owner) · `APP_URL` · `SESSION_SECRET` ·
`FIELD_ENC_KEYS` (keyring, newest first) · `HMAC_KEY` · `CRON_SECRET` · `PLATFORM_HOST` · `SINGLE_TENANT_SLUG` ·
`S3_*` (optional; without it files use the DB driver, 4 MB cap — D45) · `SMTP_*`/`MAIL_FROM` (optional; without it mail is logged) ·
`SENTRY_DSN` (optional error tracking) · `CLAMAV_HOST`/`CLAMAV_PORT` (virus scanning, required before launch — ASVS G3).

## CI
`.github/workflows/ci.yml` runs on every push/PR to `main`:
- **checks:** lint (+ security plugin, i18n, guards, boundaries), typecheck, unit/authz/tenancy tests on Postgres 16 with the RLS roles, build, JS budget.
- **security:** gitleaks, Semgrep, `pnpm audit`.
- E2E (`pnpm test:e2e`) runs before each release from a workstation or staging (it needs seeded demo accounts).
- Opt-in local secret scan: `git config core.hooksPath .githooks`.

## Pre-deploy checklist (every release)
1. `pnpm lint && pnpm typecheck && pnpm test` green.
2. `pnpm test:e2e` green (role journeys + `phase5-regression` crawler with axe).
3. `pnpm security` (gitleaks, Semgrep, `pnpm audit`) clean; ZAP baseline has no unaccepted medium+.
4. Migrations are **additive / expand-contract** (docs/13 §3). A destructive step ships one release after the code
   that stops using the column.
5. `pnpm ops:restore-test` PASS within the last 30 days.
6. Release notes list new env vars and any seed upgrade.

## Deploy
```bash
git push origin main                       # source of truth
vercel deploy --prod --yes                 # vercel-build = prisma generate && prisma migrate deploy && next build
```
If Vercel rejects the Git-triggered deploy because the commit author has no linked Vercel account, deploy from a clean
export (`git archive HEAD | tar -x -C <dir>`, copy `.vercel/`, run `vercel deploy --prod --yes` there). Do not rewrite history.

## Post-deploy verification (≤ 5 min)
1. `GET /zoomix-lms/api/health/live` → 200, `GET /zoomix-lms/api/health/ready` → 200 (DB + jobs).
2. `GET /zoomix-lms/ar/login` → 200, security headers present (CSP, HSTS, `frame-ancestors 'none'`).
3. Log in as one demo role per area (from the secrets store) and open the home dashboard.
4. `GET /zoomix-lms/ar/verify/AAAAAAAAAA` → 200 "not found" page.
5. Vercel → Logs: no 5xx spike for 10 min. If any check fails → `ops/ROLLBACK.md`.

## Seed upgrades (demo data)
The seed is idempotent and only **adds** data sets that a later phase introduced:
```bash
set -a; source ~/.zoomix-lms-secrets/prod.env; set +a      # DATABASE_URL, SEED_DEMO_PASSWORD, SEED_TOTP_FILE
pnpm db:seed
```
Never run `db:reset`, `db:perf:setup` or `seed-large.ts` against production (`seed-large` refuses non-`*_perf` DBs).

## Jobs
Production drains pg-boss from the Vercel cron (`/api/cron/jobs`, `CRON_SECRET`) — daily on the current plan. A
dedicated worker (`pnpm jobs`) is the upgrade path once traffic needs minute-level job latency (support-session
expiry notifications, exports).
