/**
 * Tenant export & deletion (docs/15 §8).
 * - Export: ZIP with one JSON file per tenant table (secrets stripped), a students workbook, and every storage
 *   object under the academy prefix. Runs as a tracked job in the tenant context (RLS → only this academy).
 * - Purge (after the 30-day grace period): deletes rows table by table in tenant context, anonymizes users that
 *   the append-only AuditLog still references (D53), deletes the storage prefix, marks the academy DELETED.
 */
import { Prisma } from '@prisma/client';
import { rootPrisma, tenantDb, tenantTx, type Tx } from '../db/prisma';
import { handlers, tracked } from '../jobs/handlers';
import { startTrackedJob } from '../jobs/enqueue';
import { buildZip } from '../storage/zip';
import { buildWorkbook } from '../excel/sheet';
import { deleteTenantObjects, getTenantObject, listTenantObjects, makeKey, putTenantObject } from '../storage/storage';
import { log } from '../observability/logger';
import { limit } from '../security/rate-limit';
import { securityAlert } from '../security/alerts';
import { DomainError } from '../core/errors';
import { notify } from '../services/notifications';

/** Never exported: credentials, tokens, transient security state, raw blobs (exported as files instead). */
const EXPORT_SKIP = new Set(['AuthSession', 'PasswordResetToken', 'RecoveryCode', 'OtpChallenge', 'IdempotencyKey', 'RateLimitHit', 'EmailVerification', 'StoredObject', 'OutboxEvent']);
const SECRET_COLUMNS = new Set(['passwordHash', 'totpSecret', 'totpSecretEnc', 'tokenHash', 'codeHash']);
/** Kept on purge: append-only audit trail (retention, D53). Users it references are anonymized instead. */
const PURGE_KEEP = new Set(['AuditLog', 'User']);

const IDENT = /^[A-Za-z][A-Za-z0-9_]*$/;
const q = (name: string) => {
  if (!IDENT.test(name)) throw new Error(`bad identifier ${name}`);
  return Prisma.raw(`"${name}"`);
};

async function tenantTables(tx: Tx): Promise<string[]> {
  const rows = await tx.$queryRaw<{ table_name: string }[]>`
    SELECT c.table_name FROM information_schema.columns c
    JOIN information_schema.tables t ON t.table_name = c.table_name AND t.table_schema = c.table_schema
    WHERE c.table_schema = 'public' AND c.column_name = 'academyId' AND t.table_type = 'BASE TABLE'
      AND c.table_name NOT IN ('PlatformAuditLog', 'ImpersonationGrant', 'MaintenanceWindow')
    ORDER BY c.table_name`;
  return rows.map((r) => r.table_name).filter((n) => IDENT.test(n));
}

/* ───────────── export ───────────── */

export async function startTenantExport(academyId: string, createdById: string | null) {
  if ((await limit(academyId, 'export', `tenant:${createdById ?? 'platform'}`)).limited) throw new DomainError('rateLimited', {}, 429);
  const job = await tenantDb(academyId).backgroundJob.create({ data: { type: 'tenant.export', input: {}, createdById, status: 'QUEUED' } });
  const { enqueue } = await import('../jobs/enqueue');
  await enqueue('tenant.export', { academyId, jobId: job.id }, { singletonKey: job.id });
  return job;
}
export { startTrackedJob };

/** Platform-requested export (docs/15 §8): audited in the platform log; only academy Admins can download. */
export async function requestTenantExport(actor: { id: string }, academyId: string, meta: { ip?: string | null; requestId?: string | null } = {}) {
  const job = await startTenantExport(academyId, null);
  await rootPrisma.platformAuditLog.create({ data: { actorId: actor.id, action: 'academy.export.requested', academyId, entityType: 'BackgroundJob', entityId: job.id, ip: meta.ip ?? null, requestId: meta.requestId ?? null } });
  return job;
}

export async function runTenantExport(academyId: string, jobId: string) {
  await tracked(academyId, jobId, async (progress) => {
    const files: { name: string; data: Buffer }[] = [];
    const counts: Record<string, number> = {};
    await tenantTx(
      academyId,
      async (tx) => {
        const tables = (await tenantTables(tx)).filter((t) => !EXPORT_SKIP.has(t));
        for (const [i, t] of tables.entries()) {
          const rows = await tx.$queryRaw<{ j: Record<string, unknown> }[]>(Prisma.sql`SELECT row_to_json(x) AS j FROM ${q(t)} x WHERE x."academyId" = ${academyId}`);
          const clean = rows.map((r) => Object.fromEntries(Object.entries(r.j).filter(([k]) => !SECRET_COLUMNS.has(k))));
          counts[t] = clean.length;
          files.push({ name: `data/${t}.json`, data: Buffer.from(JSON.stringify(clean)) });
          if (i % 10 === 0) await progress((i / tables.length) * 60);
        }
        const students = await tx.studentProfile.findMany({ include: { user: { select: { email: true, phone: true } }, homeBranch: { select: { code: true } } }, take: 100_000 });
        files.push({
          name: 'students.xlsx',
          data: await buildWorkbook([{ name: 'students', columns: ['studentCode', 'nameAr', 'nameEn', 'email', 'phone', 'branch', 'createdAt'].map((k) => ({ header: k, key: k })), rows: students.map((s) => ({ studentCode: s.studentCode, nameAr: s.nameAr, nameEn: s.nameEn, email: s.user.email ?? '', phone: s.user.phone ?? '', branch: s.homeBranch.code, createdAt: s.createdAt.toISOString() })) }]),
        });
      },
      { timeout: 280_000 },
    );
    const keys = (await listTenantObjects(academyId)).filter((k) => !k.includes('/exports/'));
    for (const [i, k] of keys.entries()) {
      const body = await getTenantObject(academyId, k);
      if (body) files.push({ name: `files/${k.slice(academyId.length + 1)}`, data: body });
      if (i % 20 === 0) await progress(60 + (i / Math.max(1, keys.length)) * 30);
    }
    files.push({ name: 'manifest.json', data: Buffer.from(JSON.stringify({ academyId, exportedAt: new Date().toISOString(), tables: counts, files: keys.length, note: 'Encrypted columns stay encrypted; credentials are not exported.' }, null, 2)) });
    const zip = buildZip(files);
    const key = makeKey(academyId, 'exports', 'zip');
    await putTenantObject(academyId, key, zip, 'application/zip');
    log.security('tenant.export.done', { academyId, bytes: zip.length });
    await securityAlert('largeExport', academyId, { kind: 'tenant.export', bytes: zip.length });
    await tenantTx(academyId, async (tx) => {
      const admins = await tx.user.findMany({ where: { role: 'ADMIN', isActive: true }, select: { id: true }, take: 50 });
      for (const a of admins) await notify(tx, { userId: a.id, type: 'tenant.export.ready', title: '', data: { jobId }, channels: ['inApp', 'email'] });
    });
    return { key, filename: `academy-export-${new Date().toISOString().slice(0, 10)}.zip`, bytes: zip.length };
  });
}

handlers['tenant.export'] = async (p) => runTenantExport(p.academyId, String(p.jobId));

/* ───────────── purge ───────────── */

/** FK edges between tenant tables (child → parent), excluding the tenant FK to Academy. */
async function fkEdges(tx: Tx) {
  // pg_catalog (not information_schema.constraint_column_usage, which hides tables the role doesn't own)
  return tx.$queryRaw<{ child: string; parent: string; col: string; nullable: string }[]>`
    SELECT cl.relname AS child, pr.relname AS parent, a.attname AS col, CASE WHEN a.attnotnull THEN 'NO' ELSE 'YES' END AS nullable
    FROM pg_constraint co
    JOIN pg_class cl ON cl.oid = co.conrelid
    JOIN pg_class pr ON pr.oid = co.confrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace
    JOIN LATERAL unnest(co.conkey) AS k(attnum) ON true
    JOIN pg_attribute a ON a.attrelid = co.conrelid AND a.attnum = k.attnum
    WHERE co.contype = 'f' AND n.nspname = 'public' AND pr.relname <> 'Academy'`;
}

/** Children before parents (Kahn); self-references are handled by nulling first. */
export function purgeOrder(tables: string[], edges: { child: string; parent: string; nullable: string }[]) {
  const hard = edges.filter((e) => e.nullable === 'NO' && e.child !== e.parent && tables.includes(e.child) && tables.includes(e.parent));
  const order: string[] = [];
  const left = new Set(tables);
  while (left.size) {
    // a table can go once no remaining table depends on it
    const ready = [...left].filter((t) => !hard.some((e) => e.parent === t && left.has(e.child)));
    if (!ready.length) throw new Error(`purge: FK cycle among ${[...left].join(',')}`);
    for (const t of ready.sort()) {
      order.push(t);
      left.delete(t);
    }
  }
  return order;
}

export async function purgeTenant(academyId: string) {
  const academy = await rootPrisma.academy.findUniqueOrThrow({ where: { id: academyId } });
  if (academy.status !== 'PENDING_DELETION' || !academy.deletionScheduledAt || academy.deletionScheduledAt > new Date()) throw new Error('purge: not due');
  const deleted: Record<string, number> = {};
  await tenantTx(
    academyId,
    async (tx) => {
      const tables = (await tenantTables(tx)).filter((t) => !PURGE_KEEP.has(t));
      const edges = await fkEdges(tx);
      // 1) break nullable references between tenant tables (cycles, self-references, links to User)
      for (const e of edges.filter((x) => x.nullable === 'YES' && tables.includes(x.child))) {
        await tx.$executeRaw(Prisma.sql`UPDATE ${q(e.child)} SET ${q(e.col)} = NULL WHERE "academyId" = ${academyId} AND ${q(e.col)} IS NOT NULL`);
      }
      // 2) delete children first
      for (const t of purgeOrder(tables, edges)) deleted[t] = await tx.$executeRaw(Prisma.sql`DELETE FROM ${q(t)} WHERE "academyId" = ${academyId}`);
      // 3) users stay only as anonymous stubs for the audit trail (D53)
      deleted.User_anonymized = await tx.$executeRaw(Prisma.sql`UPDATE "User" SET "email" = NULL, "phone" = NULL, "passwordHash" = '', "totpSecretEnc" = NULL, "totpEnabledAt" = NULL, "isActive" = false, "deletedAt" = now(), "branchId" = NULL WHERE "academyId" = ${academyId}`);
    },
    { timeout: 600_000 },
  );
  const files = await deleteTenantObjects(academyId);
  await rootPrisma.academy.update({ where: { id: academyId }, data: { status: 'DELETED', customDomain: null } });
  await rootPrisma.platformAuditLog.create({ data: { actorId: 'system', action: 'academy.purged', academyId, entityType: 'Academy', entityId: academyId, after: { deleted, files } as never } });
  log.security('tenant.purged', { academyId, files });
  return { deleted, files };
}

handlers['tenant.purge'] = async ({ academyId }) => {
  await purgeTenant(academyId);
};

/** Cron: enqueue purges whose grace period ended. */
export async function enqueueDuePurges() {
  const { enqueue } = await import('../jobs/enqueue');
  const due = await rootPrisma.academy.findMany({ where: { status: 'PENDING_DELETION', deletionScheduledAt: { lte: new Date() } }, select: { id: true }, take: 50 });
  for (const a of due) await enqueue('tenant.purge', { academyId: a.id }, { singletonKey: `purge:${a.id}` });
  return due.length;
}
