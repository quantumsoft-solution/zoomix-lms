/**
 * M14 Announcements. OWNS: Announcement.
 * Audience targeting follows the matrix scope of `communication.create`:
 *   Admin/Manager → anyone · Head → instructors · Instructor → students of own groups · Receptionist → own branch.
 */
import type { Prisma, Role } from '@prisma/client';
import type { UserCtx } from '../ctx';
import { assertCan, ForbiddenError } from '../auth/permissions';
import { audit } from '../audit/audit';
import { DomainError } from '../core/errors';
import { notify } from './notifications';

export const OWNS = ['announcement'] as const;

export interface Audience {
  roles?: Role[];
  branchIds?: string[];
  groupIds?: string[];
  programIds?: string[];
}

/** Pure: does a recipient match an audience? Empty dimension = everyone on that dimension. */
export function matches(a: Audience, r: { role: Role; branchIds: string[]; groupIds: string[]; programIds: string[] }) {
  if (a.roles?.length && !a.roles.includes(r.role)) return false;
  if (a.branchIds?.length && !a.branchIds.some((b) => r.branchIds.includes(b))) return false;
  if (a.groupIds?.length && !a.groupIds.some((g) => r.groupIds.includes(g))) return false;
  if (a.programIds?.length && !a.programIds.some((p) => r.programIds.includes(p))) return false;
  return true;
}

/** Pure: clamp the requested audience to what the author's role may target (throws if outside). */
export function clampAudience(author: { role: Role; branchId: string | null }, a: Audience, ownGroupIds: string[]): Audience {
  switch (author.role) {
    case 'ADMIN':
    case 'MANAGER':
      return a;
    case 'HEAD_INSTRUCTOR':
      if (a.roles?.some((r) => r !== 'INSTRUCTOR')) throw new ForbiddenError();
      return { ...a, roles: ['INSTRUCTOR'] };
    case 'INSTRUCTOR':
      if (a.roles?.some((r) => r !== 'STUDENT') || !a.groupIds?.length || a.groupIds.some((g) => !ownGroupIds.includes(g))) throw new ForbiddenError();
      return { roles: ['STUDENT'], groupIds: a.groupIds };
    case 'RECEPTIONIST':
      if (!author.branchId || (a.branchIds?.length && a.branchIds.some((b) => b !== author.branchId))) throw new ForbiddenError();
      return { ...a, roles: a.roles?.length ? a.roles.filter((r) => r === 'STUDENT' || r === 'INSTRUCTOR') : ['STUDENT'], branchIds: [author.branchId] };
    default:
      throw new ForbiddenError();
  }
}

async function recipientOf(ctx: UserCtx) {
  const u = ctx.user;
  if (u.role === 'STUDENT') {
    const sp = await ctx.db.studentProfile.findFirst({ where: { id: u.studentId ?? '__none__' }, include: { enrollments: { where: { status: { in: ['ACTIVE', 'COMPLETED'] } }, select: { groupId: true, group: { select: { branchId: true, level: { select: { programId: true } } } } }, take: 20 } } });
    return { role: u.role, branchIds: [sp?.homeBranchId, ...(sp?.enrollments.map((e) => e.group.branchId) ?? [])].filter((x): x is string => Boolean(x)), groupIds: sp?.enrollments.map((e) => e.groupId) ?? [], programIds: sp?.enrollments.map((e) => e.group.level.programId) ?? [] };
  }
  const groups = u.role === 'INSTRUCTOR' ? await ctx.db.group.findMany({ where: { instructorId: u.id, status: { in: ['OPEN', 'RUNNING'] } }, select: { id: true, branchId: true, level: { select: { programId: true } } }, take: 100 }) : [];
  return { role: u.role, branchIds: [u.branchId, ...groups.map((g) => g.branchId)].filter((x): x is string => Boolean(x)), groupIds: groups.map((g) => g.id), programIds: groups.map((g) => g.level.programId) };
}

/** Feed for the signed-in user (published, matching audience). Staff authors also see their own. */
export async function myAnnouncements(ctx: UserCtx, take = 20) {
  assertCan(ctx.user, 'communication', 'view');
  const rows = await ctx.db.announcement.findMany({ where: { publishAt: { lte: new Date() } }, orderBy: [{ pinned: 'desc' }, { publishAt: 'desc' }], take: 200 });
  const me = await recipientOf(ctx);
  return rows.filter((a) => a.authorId === ctx.user.id || matches(a.audience as Audience, me)).slice(0, take);
}

export async function createAnnouncement(ctx: UserCtx, input: { title: string; body: string; audience: Audience; pinned?: boolean; publishAt?: Date }) {
  assertCan(ctx.user, 'communication', 'create');
  if (input.pinned && !['ADMIN', 'MANAGER'].includes(ctx.user.role)) throw new ForbiddenError();
  const own = ctx.user.role === 'INSTRUCTOR' ? (await ctx.db.group.findMany({ where: { instructorId: ctx.user.id }, select: { id: true }, take: 200 })).map((g) => g.id) : [];
  const audience = clampAudience({ role: ctx.user.role, branchId: ctx.user.branchId }, input.audience, own);
  if (!input.title.trim() || !input.body.trim()) throw new DomainError('validation');
  return ctx.tx(async (tx) => {
    const a = await tx.announcement.create({ data: { authorId: ctx.user.id, title: input.title, body: input.body, audience: audience as Prisma.InputJsonValue, pinned: Boolean(input.pinned), publishAt: input.publishAt ?? new Date() } });
    await audit(tx, { actor: ctx.user, module: 'communication', action: 'announcement.create', entityType: 'Announcement', entityId: a.id, after: { title: a.title, audience }, meta: ctx.meta });
    // in-app fan-out (bounded); future-dated announcements notify nobody now (the feed shows them when due)
    if (a.publishAt <= new Date()) {
      const users = await tx.user.findMany({
        where: {
          isActive: true,
          deletedAt: null,
          ...(audience.roles?.length ? { role: { in: audience.roles } } : {}),
          AND: [
            audience.groupIds?.length ? { OR: [{ studentProfile: { enrollments: { some: { groupId: { in: audience.groupIds }, status: 'ACTIVE' } } } }, { instructedGroups: { some: { id: { in: audience.groupIds } } } }] } : {},
            audience.branchIds?.length ? { OR: [{ branchId: { in: audience.branchIds } }, { studentProfile: { homeBranchId: { in: audience.branchIds } } }] } : {},
            audience.programIds?.length ? { studentProfile: { enrollments: { some: { status: 'ACTIVE', group: { level: { programId: { in: audience.programIds } } } } } } } : {},
          ],
          id: { not: ctx.user.id },
        },
        select: { id: true },
        take: 2000,
      });
      for (const u of users) await notify(tx, { userId: u.id, type: 'announcement', title: a.title, data: { announcementId: a.id } });
      return { id: a.id, recipients: users.length };
    }
    return { id: a.id, recipients: 0 };
  });
}

export async function listAuthored(ctx: UserCtx) {
  assertCan(ctx.user, 'communication', 'create');
  return ctx.db.announcement.findMany({ where: ['ADMIN', 'MANAGER'].includes(ctx.user.role) ? {} : { authorId: ctx.user.id }, orderBy: { publishAt: 'desc' }, take: 100 });
}
