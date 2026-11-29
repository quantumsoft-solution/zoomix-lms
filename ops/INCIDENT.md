# Incident response (docs/12 §7) — draft (Phase 0)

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
