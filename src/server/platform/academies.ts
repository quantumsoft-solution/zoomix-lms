/**
 * Platform academy management (docs/15 §5–§8). Platform admins see ONLY registry data and aggregate counts —
 * never academic/financial rows. Every write goes to PlatformAuditLog.
 */
import type { AcademyStatus } from '@prisma/client';
import { rootPrisma, tenantDb, tenantTx } from '../db/prisma';
import { hashPassword } from '../auth/password';
import { newToken, sha256 } from '../auth/tokens';
import { DomainError } from '../core/errors';
import { notify } from '../services/notifications';
import { invalidateTenantCache } from '../tenancy/resolve';

export interface PlatformActor {
  id: string;
}

async function paudit(actor: PlatformActor, action: string, academyId: string | null, before: unknown, after: unknown, reason?: string, meta: { ip?: string | null; requestId?: string | null } = {}) {
  await rootPrisma.platformAuditLog.create({
    data: { actorId: actor.id, action, academyId, entityType: 'Academy', entityId: academyId ?? '-', before: (before ?? undefined) as never, after: (after ?? undefined) as never, reason, ip: meta.ip ?? null, requestId: meta.requestId ?? null },
  });
}

export async function listAcademies() {
  return rootPrisma.academy.findMany({ orderBy: { createdAt: 'asc' }, take: 500 });
}

/** Aggregate usage computed per tenant context (no cross-tenant query, no row data). */
export async function academyUsage(academyId: string) {
  const db = tenantDb(academyId);
  const [students, staff, branches, groups, activeEnrollments] = await Promise.all([
    db.user.count({ where: { academyId, role: 'STUDENT', deletedAt: null, isActive: true } }),
    db.user.count({ where: { academyId, role: { not: 'STUDENT' }, deletedAt: null, isActive: true } }),
    db.branch.count({ where: { academyId, isActive: true } }),
    db.group.count({ where: { academyId, deletedAt: null } }),
    db.enrollment.count({ where: { academyId, status: 'ACTIVE' } }),
  ]);
  return { students, staff, branches, groups, activeEnrollments, storageMb: 0 };
}

export async function createAcademy(actor: PlatformActor, input: { slug: string; nameAr: string; nameEn: string; plan: string; maxStudents: number; maxBranches: number; storageQuotaMb: number }, meta = {}) {
  if (['console', 'www', 'api', 'admin', 'app', 'mail'].includes(input.slug)) throw new DomainError('validation', { field: 'slug' });
  const a = await rootPrisma.academy.create({ data: { ...input, status: 'ONBOARDING' } });
  await tenantTx(a.id, async (tx) => {
    await tx.setting.createMany({ data: [{ key: 'academy.nameAr', value: input.nameAr }, { key: 'academy.nameEn', value: input.nameEn }] });
  });
  await paudit(actor, 'academy.create', a.id, null, input, undefined, meta);
  invalidateTenantCache();
  return a;
}

export async function updatePlan(actor: PlatformActor, academyId: string, input: { plan: string; maxStudents: number; maxBranches: number; storageQuotaMb: number }, meta = {}) {
  const cur = await rootPrisma.academy.findUniqueOrThrow({ where: { id: academyId } });
  await rootPrisma.academy.update({ where: { id: academyId }, data: input });
  await paudit(actor, 'academy.plan', academyId, { plan: cur.plan, maxStudents: cur.maxStudents, maxBranches: cur.maxBranches, storageQuotaMb: cur.storageQuotaMb }, input, undefined, meta);
  invalidateTenantCache();
}

const ALLOWED: Record<AcademyStatus, AcademyStatus[]> = {
  ONBOARDING: ['ACTIVE', 'SUSPENDED', 'PENDING_DELETION'],
  ACTIVE: ['SUSPENDED', 'PENDING_DELETION'],
  SUSPENDED: ['ACTIVE', 'PENDING_DELETION'],
  PENDING_DELETION: ['ACTIVE'], // cancel deletion during the grace period
  DELETED: [],
};

/** Suspend / resume / schedule deletion (30-day grace) / cancel deletion. Revokes sessions on suspend. */
export async function setAcademyStatus(actor: PlatformActor, academyId: string, to: AcademyStatus, reason: string, meta = {}) {
  const cur = await rootPrisma.academy.findUniqueOrThrow({ where: { id: academyId } });
  if (!ALLOWED[cur.status].includes(to)) throw new DomainError('invalidTransition', { from: cur.status, to }, 409);
  const data = {
    status: to,
    suspendedReason: to === 'SUSPENDED' ? reason : null,
    deletionScheduledAt: to === 'PENDING_DELETION' ? new Date(Date.now() + 30 * 86400_000) : null,
  };
  await rootPrisma.academy.update({ where: { id: academyId }, data });
  if (to === 'SUSPENDED' || to === 'PENDING_DELETION') await tenantDb(academyId).authSession.deleteMany({ where: { academyId } });
  await paudit(actor, `academy.status.${to.toLowerCase()}`, academyId, { status: cur.status }, data, reason, meta);
  invalidateTenantCache();
  // notify academy admins (docs/15 §8)
  await tenantTx(academyId, async (tx) => {
    const admins = await tx.user.findMany({ where: { academyId, role: 'ADMIN', isActive: true }, select: { id: true }, take: 50 });
    for (const a of admins) await notify(tx, { userId: a.id, type: `academy.${to.toLowerCase()}`, title: `academy.${to.toLowerCase()}`, channels: ['inApp', 'email'] });
  });
}

/** First-admin invite (docs/15 §7): creates the ADMIN user with a single-use 72h set-password link. */
export async function inviteFirstAdmin(actor: PlatformActor, academyId: string, input: { email: string; nameAr: string; nameEn: string }, appBase: string, meta = {}) {
  const academy = await rootPrisma.academy.findUniqueOrThrow({ where: { id: academyId } });
  const token = newToken();
  const user = await tenantTx(academyId, async (tx) => {
    const u = await tx.user.create({ data: { email: input.email.toLowerCase(), role: 'ADMIN', passwordHash: await hashPassword(newToken()), mustChangePassword: false, staffProfile: { create: { nameAr: input.nameAr, nameEn: input.nameEn, title: 'Admin' } } } });
    await tx.passwordResetToken.create({ data: { id: sha256(token), userId: u.id, expiresAt: new Date(Date.now() + 72 * 3600_000) } });
    await notify(tx, { userId: u.id, type: 'account.created', title: 'account.created', channels: ['email'], data: { link: `${appBase.replace('{slug}', academy.slug)}/ar/reset-password?token=${token}` } });
    return u;
  });
  await paudit(actor, 'academy.invite_admin', academyId, null, { email: input.email }, undefined, meta);
  return { userId: user.id };
}
