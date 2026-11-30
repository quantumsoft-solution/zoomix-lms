/**
 * Support sessions / impersonation (docs/15 §5, docs/02 §3). A platform admin, after TOTP step-up, opens a
 * time-limited (≤ 60 min) session AS an academy ADMIN with a reason. The console gets a single-use entry code
 * (valid 2 min) that the academy host exchanges for a session flagged `impersonatorId`. Academy admins are
 * notified at start and end; every request is audited; the session auto-expires.
 */
import { rootPrisma, tenantDb, tenantTx } from '../db/prisma';
import { newToken, sha256 } from '../auth/tokens';
import { DomainError } from '../core/errors';
import { audit } from '../audit/audit';
import { notify } from '../services/notifications';
import { verifyPlatformTotp } from './auth';
import { limit } from '../security/rate-limit';
import { securityAlert } from '../security/alerts';
import type { PlatformActor } from './academies';

const HANDOFF_MS = 2 * 60_000;

async function notifyAdmins(academyId: string, type: 'support.started' | 'support.ended', title: string) {
  await tenantTx(academyId, async (tx) => {
    const admins = await tx.user.findMany({ where: { role: 'ADMIN', isActive: true }, select: { id: true }, take: 50 });
    for (const a of admins) await notify(tx, { userId: a.id, type, title, channels: ['inApp', 'email'] });
  });
}

export async function listAcademyAdmins(academyId: string) {
  return tenantDb(academyId).user.findMany({ where: { role: 'ADMIN', isActive: true, deletedAt: null }, select: { id: true, email: true, staffProfile: { select: { nameAr: true, nameEn: true } } }, take: 50 });
}

export async function startImpersonation(actor: PlatformActor, input: { academyId: string; targetUserId: string; reason: string; minutes: number; code: string }, meta: { ip?: string | null; requestId?: string | null } = {}) {
  if ((await limit('platform', 'impersonate', actor.id)).limited) throw new DomainError('rateLimited', {}, 429);
  if (!(await verifyPlatformTotp(actor.id, input.code))) throw new DomainError('stepUpRequired', {}, 401);
  if (input.reason.trim().length < 10) throw new DomainError('reasonRequired');
  const minutes = Math.round(input.minutes);
  if (minutes < 5 || minutes > 60) throw new DomainError('validation');
  const academy = await rootPrisma.academy.findUniqueOrThrow({ where: { id: input.academyId } });
  if (!['ACTIVE', 'ONBOARDING'].includes(academy.status)) throw new DomainError('invalidTransition', { from: academy.status, to: 'SUPPORT' }, 409);
  const target = await tenantDb(input.academyId).user.findFirst({ where: { id: input.targetUserId, role: 'ADMIN', isActive: true, deletedAt: null } });
  if (!target) throw new DomainError('notFound', {}, 404);
  const open = await rootPrisma.impersonationGrant.findFirst({ where: { platformUserId: actor.id, endedAt: null, expiresAt: { gt: new Date() } } });
  if (open) throw new DomainError('supportSessionOpen', {}, 409);
  const code = newToken();
  const grant = await rootPrisma.impersonationGrant.create({ data: { platformUserId: actor.id, academyId: input.academyId, targetUserId: target.id, reason: input.reason.trim(), expiresAt: new Date(Date.now() + minutes * 60_000), handoffHash: sha256(code) } });
  await rootPrisma.platformAuditLog.create({ data: { actorId: actor.id, action: 'support.start', academyId: input.academyId, entityType: 'ImpersonationGrant', entityId: grant.id, after: { targetUserId: target.id, minutes } as never, reason: input.reason, ip: meta.ip ?? null, requestId: meta.requestId ?? null } });
  await notifyAdmins(input.academyId, 'support.started', `${minutes}`);
  await securityAlert('impersonation', null, { academyId: input.academyId, platformUserId: actor.id, minutes });
  return { grantId: grant.id, code, expiresAt: grant.expiresAt, slug: academy.slug };
}

/** Academy host: exchange the single-use code for a support session token. */
export async function redeemImpersonation(academyId: string, code: string, meta: { ip?: string | null; userAgent?: string | null; requestId?: string | null } = {}) {
  if (!code || code.length > 200) return null;
  const grant = await rootPrisma.impersonationGrant.findUnique({ where: { handoffHash: sha256(code) } });
  const now = Date.now();
  if (!grant || grant.academyId !== academyId || grant.handoffUsedAt || grant.endedAt || grant.expiresAt.getTime() <= now || now - grant.startedAt.getTime() > HANDOFF_MS) return null;
  const used = await rootPrisma.impersonationGrant.updateMany({ where: { id: grant.id, handoffUsedAt: null }, data: { handoffUsedAt: new Date() } });
  if (used.count !== 1) return null; // raced
  const token = newToken();
  await tenantTx(academyId, async (tx) => {
    await tx.authSession.create({ data: { id: sha256(token), userId: grant.targetUserId, expiresAt: grant.expiresAt, absoluteExpiresAt: grant.expiresAt, impersonatorId: grant.platformUserId, impersonationGrantId: grant.id, ip: meta.ip ?? null, userAgent: meta.userAgent ?? null } });
    const target = await tx.user.findFirstOrThrow({ where: { id: grant.targetUserId } });
    await audit(tx, { actor: { id: target.id, role: target.role, impersonatorId: grant.platformUserId }, module: 'users', action: 'support.session.start', entityType: 'ImpersonationGrant', entityId: grant.id, reason: grant.reason, meta });
  });
  return { token, expiresAt: grant.expiresAt };
}

/** End from the banner ("End now") or from the console. */
export async function endImpersonation(academyId: string, grantId: string, by: 'support' | 'expired' = 'support') {
  const g = await rootPrisma.impersonationGrant.findFirst({ where: { id: grantId, academyId } });
  if (!g || g.endNotified) return;
  await rootPrisma.impersonationGrant.update({ where: { id: g.id }, data: { endedAt: g.endedAt ?? new Date(), endNotified: true } });
  await tenantDb(academyId).authSession.deleteMany({ where: { impersonationGrantId: g.id } });
  await rootPrisma.platformAuditLog.create({ data: { actorId: by === 'expired' ? 'system' : g.platformUserId, action: by === 'expired' ? 'support.expired' : 'support.end', academyId, entityType: 'ImpersonationGrant', entityId: g.id } });
  await notifyAdmins(academyId, 'support.ended', '');
}

/** Cron: close expired grants and notify (auto-expiry). */
export async function sweepExpiredGrants() {
  const due = await rootPrisma.impersonationGrant.findMany({ where: { endNotified: false, OR: [{ expiresAt: { lte: new Date() } }, { endedAt: { not: null } }] }, take: 100 });
  for (const g of due) await endImpersonation(g.academyId, g.id, g.endedAt ? 'support' : 'expired');
  return due.length;
}

/** Banner info for a support session (end time). */
export async function supportGrant(grantId: string | null | undefined) {
  if (!grantId) return null;
  return rootPrisma.impersonationGrant.findUnique({ where: { id: grantId }, select: { id: true, expiresAt: true, academyId: true } });
}

/** Open support sessions of a platform user (console shows them with an End button). */
export async function openGrantsOf(platformUserId: string) {
  return rootPrisma.impersonationGrant.findMany({ where: { platformUserId, endedAt: null, expiresAt: { gt: new Date() } }, orderBy: { startedAt: 'desc' }, take: 10 });
}
