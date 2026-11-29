# Rollback runbook (docs/14) — Phase 5 draft

**Decision rule:** roll back first, investigate second. Any of: 5xx > 1 % for 5 min, login broken, tenant-isolation
doubt, data written wrongly → roll back.

## 1. App rollback (≈ 1 min)
- Vercel → Project `zoomix-lms` → Deployments → previous **Ready** production deployment → *Promote to Production*,
  or `vercel rollback <deployment-url> --yes`.
- Migrations are expand-only, so the previous build runs against the newer schema. **Never** run a down-migration.

## 2. Bad migration
- If a migration failed half-way, `prisma migrate deploy` stops; the app keeps serving the old build. Fix forward
  with a new migration; mark the failed one with `prisma migrate resolve --rolled-back <name>` only after confirming
  nothing was applied (check `_prisma_migrations`).
- After any manual SQL, run `SELECT zmx_apply_tenancy();` to re-assert RLS, policies and grants.

## 3. Bad data (wrong writes)
- Scope it with the audit log (entity, before/after, request id).
- Small scope: correct through the app (audited, with reason).
- Large scope: Neon point-in-time restore into a **branch** at T-1 min → copy the affected rows back with a reviewed
  script (per tenant) → audit entry `ops.restore` with the reason. See `BACKUP-RESTORE.md` §Per-tenant restore.

## 4. Security incident
Rotate `SESSION_SECRET` (logs everyone out), rotate `CRON_SECRET`, revoke support grants, then follow `INCIDENT.md`.
Rotating `FIELD_ENC_KEYS`: add the new key first (keyring), deploy, re-encrypt job, then drop the old key.

## 5. After a rollback
Write the incident note (timeline, impact, tenants affected, fix) in `INCIDENT.md` format within 24 h.
