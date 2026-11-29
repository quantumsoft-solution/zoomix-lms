# 15 — Multi-Tenancy Standard

The platform is sold as SaaS to many academies. **ZOOMIX Academy is tenant #1** (`slug = zoomix`).
The platform owner is **QuantumSoft**, whose operators have the `PLATFORM_ADMIN` role.

## 1. Model
- **Shared database, shared schema.** Every tenant-owned table has `academyId TEXT NOT NULL` with a FK to
  `Academy(id)`. That includes users, sessions, branches, programs, groups, sessions, enrollments,
  payments, receipts, audit log, settings, notifications, files, KPI/survey rows, idempotency keys and
  outbox rows. Child tables carry `academyId` too, so RLS never needs a join.
- **Platform-owned tables (no RLS):**
  - `Academy` (tenant registry, plan and limits, domains, status);
  - `PlatformUser` + `PlatformSession` (QuantumSoft operators);
  - `PlatformAuditLog`, `ImpersonationGrant`.
- **Composite uniqueness** always includes `academyId`:
  - `User(academyId, email)`, `User(academyId, phone)`;
  - `Branch(academyId, code)`, `Program(academyId, code|slug)`, `Group(academyId, code)`;
  - `StudentProfile(academyId, studentCode)`, `Receipt(academyId, number)`;
  - `ReceiptSequence(academyId, branchId, year)`, `CertificateSequence(academyId, year)`;
  - `Setting(academyId, key)`.
  - The certificate `verificationCode` is globally unique (random), but lookups are still filtered by the
    host's academy.
- **Indexes start with `academyId`** (docs/13).

## 2. Tenant resolution
- By host:
  - `{slug}.{PLATFORM_BASE_DOMAIN}` (e.g. `zoomix.zoomix-lms.app`);
  - or a verified **custom domain** (`Academy.customDomain`, e.g. `lms.zoomix.academy`).
  - The platform console lives only on `PLATFORM_HOST` (e.g. `console.zoomix-lms.app`).
- Dev: `zoomix.localhost:3000` (browsers resolve `*.localhost`). `localhost:3000` falls back to
  `DEV_DEFAULT_TENANT` when `NODE_ENV !== production`. `console.localhost:3000` is the platform host.
- `requireTenant()` (React-cached per request) reads the `Host` header and loads the `Academy` (cached
  60 s). An unknown host → 404. A `SUSPENDED` academy → a branded "suspended" page; `PENDING_DELETION`
  → read-only page.
- Client-supplied tenant hints (headers, query, cookies) are **ignored**. Only the Host is used, and the
  session check below makes a spoofed Host useless.

## 3. Sessions bound to one academy
- `AuthSession.academyId` is set at login to the resolved tenant. On every request, `resolveSession` loads
  the session **inside that tenant's RLS context**. A token minted on academy A is invisible on academy B,
  so it's rejected.
- Cookies are host-only (no `Domain` attribute), so browsers don't send academy A's cookie to academy B.

## 4. Isolation in layers (defense in depth)
1. **Repository layer.**
   - `scopeWhere(user, module, entity)` always includes `{ academyId: user.academyId }`.
   - Services get a `TenantCtx { academyId, user, db }`. `db` is the tenant-bound Prisma client.
   - Prisma model access without a tenant context is impossible: the root `prisma` export is not used by
     services (lint rule `no-root-prisma` outside `src/server/db` and `src/server/platform`).
2. **PostgreSQL Row-Level Security** on every tenant table:
   ```sql
   ALTER TABLE "X" ENABLE ROW LEVEL SECURITY; ALTER TABLE "X" FORCE ROW LEVEL SECURITY;
   CREATE POLICY tenant_isolation ON "X"
     USING ("academyId" = current_setting('app.current_academy', true))
     WITH CHECK ("academyId" = current_setting('app.current_academy', true));
   ```
   - The app connects as `zoomix_app` (`NOSUPERUSER NOBYPASSRLS`).
   - The tenant-bound client runs every query inside a transaction that first executes
     `SELECT set_config('app.current_academy', $academyId, true)` (transaction-local, so it's safe with
     pooling).
   - With no context, `current_setting` is NULL, so **zero rows**: deny by default.
3. **Storage.**
   - Object keys are `{academyId}/{purpose}/{cuid}`. The signer refuses to sign a key whose prefix isn't
     the current academy.
   - Upload policies are bound to the prefix.
4. **Jobs.**
   - Every payload has `academyId`. The worker wraps the handler in `withTenant(academyId)`.
   - A payload without `academyId` is rejected (moved to DLQ).
   - Platform-wide jobs, like "for each academy run X", fan out into per-academy jobs.
5. **Cache.** Keys must start with `{academyId}:` (docs/13 §4). The cache helper throws otherwise.

Search, reports and exports go through the same services, so they inherit all five layers.

## 5. PLATFORM_ADMIN (QuantumSoft)
- Separate identity store (`PlatformUser`), separate host, **mandatory TOTP**, separate session cookie.
- **Can:**
  - create academies, **suspend** and resume them, and **delete** them (with a grace period, §8);
  - set the **plan and limits** (max students, max branches, storage GB);
  - **view usage** (counts and storage per academy, computed per tenant context);
  - manage DLQ and maintenance windows;
  - invite an academy's first Admin.
- **Cannot** read academy academic or financial data. Platform screens only show aggregates (counts, bytes).
- **Impersonation (support):**
  - Requires a **reason**, a **time limit** (≤ 60 min) and step-up. It creates an `ImpersonationGrant`.
  - It opens a session on the academy host as a chosen academy ADMIN user, flagged
    `AuthSession.impersonatorId`.
  - A **red banner** is shown on every page ("Support session by QuantumSoft — ends at hh:mm — End now").
  - Every request in that session is written to `AuditLog` with `impersonatorId`.
  - A **notification** is sent to all academy Admins when it starts and ends.
  - It auto-expires.

## 6. Per-academy settings & plan
- **Settings (per academy):**
  - branding (name AR/EN, logo, primary color), domain/custom domain, enabled languages, default locale;
  - timezone, currency, email sender (from name/address), SMTP override;
  - SMS/WhatsApp provider + **credentials encrypted** (docs/12 §4.3);
  - 2FA enforcement per role, plus all the docs/04 academic/finance defaults.
- **Plan limits** are on `Academy` (`maxStudents`, `maxBranches`, `storageQuotaMb`). They're enforced in
  services: creating a student/branch or uploading over the limit → a clear error, and the Admin sees a
  usage meter.

## 7. Onboarding
1. Platform creates the academy (slug, name, plan) → status `ONBOARDING`, default settings copied.
2. First-admin **invite** (email link, single use, 72 h) → the admin sets a password and enrolls TOTP.
3. **Setup wizard** for the academy Admin: branding → branches & rooms → programs & levels → users import
   → done. Status becomes `ACTIVE`.

## 8. Tenant export & deletion
- **Full export** (Admin with step-up, or Platform on request):
  - A job builds a ZIP of one JSON file per table, Excel workbooks for the main entities, and all storage
    objects under the prefix.
  - The download is a signed URL valid for 24 h. The export is audited.
- **Deletion:**
  - Platform marks `PENDING_DELETION` with a **30-day grace period**: read-only, admins notified, and the
    export stays available.
  - After the grace period, a job deletes all rows `WHERE academyId = ?` table by table (in tenant context)
    and the storage prefix, then marks `DELETED`. The platform audit is kept.
  - It can be cancelled during the grace period.

## 9. Tests (mandatory)
`tests/tenancy/` creates **two academies** (A, B) with the same role users and look-alike data, then
verifies:
- **Endpoints/services:** for each service function, A's user can't read, update or count B's rows by ID or by list.
- **RLS at DB level with app checks disabled:**
  - Using the raw tenant client with context A, `findMany` with no `where` returns only A's rows on every
    tenant table.
  - Inserting a row with B's `academyId` under context A fails.
  - With no context, every table returns zero rows.
- **Sessions:** a token from A presented on B's host → unauthenticated.
- **Files:** signing a key under B's prefix in A's context throws.
- **Jobs:** a job enqueued for A only touches A. A job without `academyId` → DLQ.
- **Reports, exports, search** return only A's data. **Cache** keys without an academy throw.
- **Uniqueness:** the same phone/email/branch code can exist in A and B.

The Tenant isolation result (pass/fail) is reported at the end of every phase.
