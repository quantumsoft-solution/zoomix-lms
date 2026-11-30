# Incident response (docs/12 §7) — Phase 6 final

1. **Triage:** severity (S1 data exposure / S2 outage / S3 degraded), incident lead, a timeline doc. Use the
   correlation `X-Request-Id` to pull logs.
2. **Revoke sessions:**
   - one user: `DELETE FROM "AuthSession" WHERE "userId" = …` (in tenant context), or "log out all devices";
   - one tenant: suspend the academy (platform console) + delete its sessions;
   - global: rotate `SESSION_SECRET` and truncate `AuthSession`/`PlatformSession`.
3. **Rotate secrets:**
   - the DB password of `zoomix_app`;
   - `FIELD_ENC_KEYS`: add a new kid first, run the re-encrypt job, then remove the old one;
   - `HMAC_KEY` (needs a rehash job), S3 keys, SMTP and SMS provider credentials.
4. **Isolate a tenant:** set `Academy.status = SUSPENDED` (the app serves the suspended page; sessions are
   rejected).
5. **Restore** if data was corrupted: follow `BACKUP-RESTORE.md` (per-tenant procedure if only one academy is affected).
6. **Notify:**
   - affected academy admins in-app + email;
   - under the Egyptian PDPL (Law 151/2020), the regulator within 72 h of a personal-data breach;
   - affected users with what happened, what data, and what to do.
7. **Post-mortem** within 5 working days: root cause, timeline, what worked, actions with owners.

## Signals (docs/12 §6) — where alerts come from
- `alert.failedLogins` (> 20 failed logins / 5 min per academy), `alert.permissionDenials` (> 50 / 5 min per user),
  `alert.largeExport` (> 1,000 rows or a full academy export), `alert.impersonation` (every support session):
  security log lines tagged `alert: true`. Academy admins also get an in-app "security alert" notification.
- `csp.violation` (browser reports via `/api/csp-report`), `authz.denied` / `authz.not_found`, `auth.lockout`.
- Error tracking: `ErrorReporter` (Sentry when `SENTRY_DSN` is set), with PII scrubbed.

## Contain quickly
| Situation | Action |
|---|---|
| Credential stuffing on one academy | Rate limits already apply. Schedule a short read-only window if writes are suspicious, and force a password reset of affected accounts (Admin → user → reset) |
| Compromised admin account | Admin 2FA reset + password reset (both revoke sessions), review the audit log for that actor, revert changes through the app (audited, with reason) |
| Suspected cross-tenant exposure | Suspend the affected academies (console), run `pnpm ops:tenant-isolation` against production read-only creds, escalate to S1 |
| Personal-data breach | Follow §6 Notify (PDPL 72 h). Use the student data export to tell each data subject what was exposed |

## Communication templates
- **Status page / banner:** "We are investigating an issue affecting <service>. Your data is safe; updates every 30 minutes."
- **Academy admins (breach):** what happened, which data categories, time window, what we did, what they should do, contact.
