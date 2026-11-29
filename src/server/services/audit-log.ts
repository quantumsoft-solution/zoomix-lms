/**
 * M18 Audit viewer & export. Read-only (append-only table). Export runs as a background job (docs/13 §1),
 * requires step-up at the action layer (docs/12 AC-7) and is itself audited.
 */
import type { Prisma } from '@prisma/client';
import type { UserCtx } from '../ctx';
import { makeCtx } from '../ctx';
import { tenantDb } from '../db/prisma';
import { assertCan } from '../auth/permissions';
import { audit } from '../audit/audit';
import { afterCursor, decodeCursor, toPage } from '../core/pagination';
import { buildWorkbook } from '../excel/sheet';
import { makeKey, putTenantObject } from '../storage/storage';
import { handlers, tracked } from '../jobs/handlers';
import { startTrackedJob } from '../jobs/enqueue';
import { log } from '../observability/logger';

export interface AuditFilter {
  actorId?: string;
  module?: string;
  entityType?: string;
  entityId?: string;
  from?: string;
  to?: string;
}

function where(academyId: string, f: AuditFilter): Prisma.AuditLogWhereInput {
  return {
    academyId,
    ...(f.actorId ? { actorId: f.actorId } : {}),
    ...(f.module ? { module: f.module } : {}),
    ...(f.entityType ? { entityType: f.entityType } : {}),
    ...(f.entityId ? { entityId: f.entityId } : {}),
    ...(f.from || f.to ? { createdAt: { ...(f.from ? { gte: new Date(f.from) } : {}), ...(f.to ? { lte: new Date(`${f.to}T23:59:59Z`) } : {}) } } : {}),
  };
}

export async function listAudit(ctx: UserCtx, f: AuditFilter & { cursor?: string; take?: number }) {
  assertCan(ctx.user, 'audit', 'view');
  const take = Math.min(f.take ?? 50, 100);
  const rows = await ctx.db.auditLog.findMany({
    where: { AND: [where(ctx.academyId, f), afterCursor(decodeCursor(f.cursor))] },
    include: { actor: { select: { email: true, role: true, staffProfile: { select: { nameAr: true, nameEn: true } }, instructorProfile: { select: { nameAr: true, nameEn: true } }, studentProfile: { select: { nameAr: true, nameEn: true } } } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: take + 1,
  });
  return toPage(rows, take);
}

export async function auditModules(ctx: UserCtx) {
  assertCan(ctx.user, 'audit', 'view');
  const rows = await ctx.db.auditLog.groupBy({ by: ['module'], where: { academyId: ctx.academyId }, _count: true, orderBy: { module: 'asc' } });
  return rows.map((r) => r.module);
}

export async function startAuditExport(ctx: UserCtx, f: AuditFilter) {
  assertCan(ctx.user, 'audit', 'export');
  const job = await startTrackedJob(ctx.academyId, 'audit.export', ctx.user.id, f as Prisma.InputJsonValue);
  await audit(ctx.db, { actor: ctx.user, module: 'audit', action: 'audit.export', entityType: 'BackgroundJob', entityId: job.id, after: f, meta: ctx.meta });
  log.security('export.started', { academyId: ctx.academyId, userId: ctx.user.id, kind: 'audit' });
  return { jobId: job.id };
}

const MAX_EXPORT_ROWS = 100_000;

export async function runAuditExport(academyId: string, jobId: string) {
  await tracked(academyId, jobId, async (progress) => {
    const db = tenantDb(academyId);
    const job = await db.backgroundJob.findFirstOrThrow({ where: { id: jobId } });
    const f = (job.input ?? {}) as AuditFilter;
    const rows: Record<string, unknown>[] = [];
    let cursor: string | undefined;
    const actor = await db.user.findFirstOrThrow({ where: { id: job.createdById! } });
    const ctx = makeCtx(academyId, { id: actor.id, academyId, role: actor.role, branchId: actor.branchId, supervisesAll: actor.supervisesAll, nameAr: '', nameEn: '', locale: actor.locale });
    do {
      const page = await listAudit(ctx, { ...f, cursor, take: 100 });
      for (const r of page.items) {
        rows.push({ createdAt: r.createdAt.toISOString(), actor: r.actor?.email ?? r.actorId ?? '', role: r.actorRole ?? '', module: r.module, action: r.action, entityType: r.entityType, entityId: r.entityId, reason: r.reason ?? '', before: JSON.stringify(r.before ?? null), after: JSON.stringify(r.after ?? null), ip: r.ip ?? '', requestId: r.requestId ?? '' });
      }
      cursor = page.nextCursor ?? undefined;
      if (rows.length % 1000 === 0) await progress(Math.min(90, rows.length / 1000));
    } while (cursor && rows.length < MAX_EXPORT_ROWS);
    const cols = ['createdAt', 'actor', 'role', 'module', 'action', 'entityType', 'entityId', 'reason', 'before', 'after', 'ip', 'requestId'];
    const buf = await buildWorkbook([{ name: 'audit', columns: cols.map((c) => ({ header: c, key: c, width: c === 'before' || c === 'after' ? 60 : 22 })), rows }]);
    const key = makeKey(academyId, 'exports', 'xlsx');
    await putTenantObject(academyId, key, buf, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    return { key, filename: `audit-${new Date().toISOString().slice(0, 10)}.xlsx`, rows: rows.length };
  });
}

handlers['audit.export'] = async (p) => runAuditExport(p.academyId, String(p.jobId));
