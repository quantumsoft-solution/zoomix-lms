/**
 * M8 Learning content. OWNS: ContentItem, ContentView.
 * Maker/checker (docs/02 §5): instructor uploads (DRAFT → PENDING), head approves/rejects (never own work).
 * Students see an item only if APPROVED, released (releaseAt ≤ now) and they hold an ACTIVE enrollment in
 * the group — enforced by the scope layer (entity 'content', scope SELF).
 */
import type { Prisma, ReleaseMode } from '@prisma/client';
import type { UserCtx } from '../ctx';
import type { Tx } from '../db/prisma';
import { assertCan, assertNotSelfApproval, ForbiddenError, NotFoundError } from '../auth/permissions';
import { scopeWhere } from '../auth/scope';
import { audit } from '../audit/audit';
import { DomainError } from '../core/errors';
import { assertTransition, CONTENT } from '../state/machines';
import { notify } from './notifications';
import { assertTenantKey, signTenantUrl } from '../storage/storage';

export const OWNS = ['contentItem', 'contentView'] as const;

export interface ContentInput {
  id?: string;
  groupId: string;
  sessionPlanId?: string | null;
  type: 'FILE' | 'SLIDES' | 'VIDEO' | 'LINK' | 'RECORDING';
  title: string;
  description?: string;
  url?: string | null;
  file?: { key: string; name: string; size: number; mime: string } | null;
  releaseMode: ReleaseMode;
  releaseAt?: Date | null;
}

export async function listGroupContent(ctx: UserCtx, groupId: string) {
  assertCan(ctx.user, 'content', 'view');
  const rows = await ctx.db.contentItem.findMany({
    where: { AND: [scopeWhere(ctx.user, 'content', 'content'), { groupId }] },
    include: { sessionPlan: { select: { order: true, titleAr: true, titleEn: true } }, views: ctx.user.studentId ? { where: { studentId: ctx.user.studentId }, select: { id: true } } : false },
    orderBy: [{ sessionPlan: { order: 'asc' } }, { createdAt: 'asc' }],
    take: 500,
  });
  return rows;
}

/** Instructor: own groups; Admin: any (content Full). Uses the content grant's scope for the group. */
async function assertGroupForInstructor(ctx: UserCtx, db: Tx | UserCtx['db'], groupId: string) {
  const g = await db.group.findFirst({ where: { AND: [scopeWhere(ctx.user, 'content', 'group'), { id: groupId }] } });
  if (!g) throw new NotFoundError();
  return g;
}

/** Create / edit a DRAFT (or a REJECTED item, which returns to DRAFT on edit). */
export async function saveContent(ctx: UserCtx, input: ContentInput) {
  assertCan(ctx.user, 'content', input.id ? 'update' : 'create');
  if (input.type === 'VIDEO' || input.type === 'LINK' || input.type === 'RECORDING') {
    if (!input.url) throw new DomainError('urlRequired');
  } else if (!input.file && !input.id) throw new DomainError('fileRequired');
  if (input.file) assertTenantKey(ctx.academyId, input.file.key);
  if (input.releaseMode === 'AT_DATE' && !input.releaseAt) throw new DomainError('releaseDateRequired');
  return ctx.tx(async (tx) => {
    const g = await assertGroupForInstructor(ctx, tx, input.groupId);
    if (input.sessionPlanId && !(await tx.sessionPlan.findFirst({ where: { id: input.sessionPlanId, levelId: g.levelId } }))) throw new NotFoundError();
    const data = {
      sessionPlanId: input.sessionPlanId ?? null,
      type: input.type,
      title: input.title,
      description: input.description ?? null,
      url: input.url ?? null,
      ...(input.file ? { fileKey: input.file.key, sizeBytes: input.file.size, mime: input.file.mime } : {}),
      releaseMode: input.releaseMode,
      releaseAt: input.releaseMode === 'AT_DATE' ? input.releaseAt : null,
    };
    if (!input.id) {
      const c = await tx.contentItem.create({ data: { ...data, groupId: g.id, levelId: g.levelId, uploadedById: ctx.user.id } });
      await audit(tx, { actor: ctx.user, module: 'content', action: 'content.create', entityType: 'ContentItem', entityId: c.id, after: data, meta: ctx.meta });
      return { id: c.id };
    }
    const cur = await tx.contentItem.findFirst({ where: { AND: [scopeWhere(ctx.user, 'content', 'content'), { id: input.id }] } });
    if (!cur) throw new NotFoundError();
    if (cur.status === 'PENDING' || cur.status === 'APPROVED') throw new DomainError('contentLocked', {}, 409);
    await tx.contentItem.update({ where: { id: cur.id }, data: { ...data, status: 'DRAFT' } });
    await audit(tx, { actor: ctx.user, module: 'content', action: 'content.update', entityType: 'ContentItem', entityId: cur.id, before: { title: cur.title, status: cur.status }, after: data, meta: ctx.meta });
    return { id: cur.id };
  });
}

export async function submitContent(ctx: UserCtx, id: string) {
  assertCan(ctx.user, 'content', 'submit');
  return ctx.tx(async (tx) => {
    const c = await tx.contentItem.findFirst({ where: { AND: [scopeWhere(ctx.user, 'content', 'content'), { id }] }, include: { group: true } });
    if (!c) throw new NotFoundError();
    assertTransition(CONTENT, c.status === 'REJECTED' ? 'DRAFT' : c.status, 'PENDING');
    await tx.contentItem.update({ where: { id }, data: { status: 'PENDING', submittedAt: new Date() } });
    await audit(tx, { actor: ctx.user, module: 'content', action: 'content.submit', entityType: 'ContentItem', entityId: id, meta: ctx.meta });
    for (const h of await headsFor(tx, c.group.instructorId)) await notify(tx, { userId: h, type: 'content.submitted', title: c.title, data: { contentId: id } });
  });
}

async function headsFor(tx: Tx, instructorId: string | null) {
  const sup = instructorId ? (await tx.instructorProfile.findFirst({ where: { userId: instructorId } }))?.supervisorId : null;
  if (sup) return [sup];
  return (await tx.user.findMany({ where: { role: 'HEAD_INSTRUCTOR', isActive: true }, select: { id: true }, take: 20 })).map((u) => u.id);
}

/** Head decision. Release time is fixed at approval: ON_APPROVAL → now, AT_DATE → chosen, ON_SESSION → session start. */
export async function reviewContent(ctx: UserCtx, input: { id: string; approve: boolean; comment?: string }) {
  assertCan(ctx.user, 'content', input.approve ? 'approve' : 'reject');
  if (!input.approve && !input.comment?.trim()) throw new DomainError('reasonRequired');
  return ctx.tx(async (tx) => {
    const c = await tx.contentItem.findFirst({ where: { AND: [scopeWhere(ctx.user, 'content', 'content'), { id: input.id }] } });
    if (!c) throw new NotFoundError();
    assertNotSelfApproval(ctx.user, c.uploadedById);
    assertTransition(CONTENT, c.status, input.approve ? 'APPROVED' : 'REJECTED');
    let releaseAt: Date | null = c.releaseAt;
    if (input.approve) {
      if (c.releaseMode === 'ON_APPROVAL') releaseAt = new Date();
      if (c.releaseMode === 'ON_SESSION') {
        const s = c.sessionPlanId ? await tx.session.findFirst({ where: { groupId: c.groupId, sessionPlanId: c.sessionPlanId, status: { not: 'CANCELLED' } }, orderBy: { startAt: 'asc' } }) : null;
        releaseAt = s ? (s.status === 'HELD' ? new Date() : s.startAt) : new Date();
      }
    }
    await tx.contentItem.update({
      where: { id: c.id },
      data: { status: input.approve ? 'APPROVED' : 'REJECTED', reviewedById: ctx.user.id, reviewedAt: new Date(), reviewComment: input.comment ?? null, releaseAt, rejectedOnce: c.rejectedOnce || !input.approve },
    });
    await audit(tx, { actor: ctx.user, module: 'content', action: input.approve ? 'content.approve' : 'content.reject', entityType: 'ContentItem', entityId: c.id, before: { status: c.status }, after: { status: input.approve ? 'APPROVED' : 'REJECTED', releaseAt }, reason: input.comment, meta: ctx.meta });
    await notify(tx, { userId: c.uploadedById, type: input.approve ? 'content.approved' : 'content.rejected', title: c.title, data: { contentId: c.id } });
  });
}

/** Called when a session is HELD: ON_SESSION content linked to it opens immediately (M8 AC). Caller's tx. */
export async function releaseOnSessionTx(tx: Tx, groupId: string, sessionPlanId: string | null) {
  if (!sessionPlanId) return;
  await tx.contentItem.updateMany({ where: { groupId, sessionPlanId, status: 'APPROVED', releaseMode: 'ON_SESSION', releaseAt: { gt: new Date() } }, data: { releaseAt: new Date() } });
}

/** Copy to other groups of the same level (docs/04 §7): copies keep the approval if unchanged. */
export async function copyContent(ctx: UserCtx, input: { id: string; groupIds: string[] }) {
  assertCan(ctx.user, 'content', 'create');
  return ctx.tx(async (tx) => {
    const c = await tx.contentItem.findFirst({ where: { AND: [scopeWhere(ctx.user, 'content', 'content'), { id: input.id }] } });
    if (!c) throw new NotFoundError();
    const targets = await tx.group.findMany({ where: { AND: [scopeWhere(ctx.user, 'groups', 'group'), { id: { in: input.groupIds }, levelId: c.levelId }] }, take: 50 });
    if (targets.length !== input.groupIds.length) throw new NotFoundError();
    for (const g of targets) {
      const { id: _id, groupId: _g, createdAt: _c, updatedAt: _u, ...rest } = c;
      await tx.contentItem.create({ data: { ...rest, groupId: g.id, copiedFromId: c.id, uploadedById: c.uploadedById } as Prisma.ContentItemUncheckedCreateInput });
    }
    await audit(tx, { actor: ctx.user, module: 'content', action: 'content.copy', entityType: 'ContentItem', entityId: c.id, after: { groupIds: input.groupIds }, meta: ctx.meta });
    return { copies: targets.length };
  });
}

/** Signed download URL (5 min) after the scope check — a student asking for unapproved content gets 404 (M8 AC). */
export async function contentFileUrl(ctx: UserCtx, id: string) {
  assertCan(ctx.user, 'content', 'view');
  const c = await ctx.db.contentItem.findFirst({ where: { AND: [scopeWhere(ctx.user, 'content', 'content'), { id }] } });
  if (!c || !c.fileKey) throw new NotFoundError();
  if (ctx.user.studentId) await markViewed(ctx, c.id);
  return signTenantUrl(ctx.academyId, c.fileKey, `${c.title}.${c.fileKey.split('.').pop()}`);
}

export async function markViewed(ctx: UserCtx, id: string) {
  if (!ctx.user.studentId) throw new ForbiddenError();
  const c = await ctx.db.contentItem.findFirst({ where: { AND: [scopeWhere(ctx.user, 'content', 'content'), { id }] } });
  if (!c) throw new NotFoundError();
  await ctx.db.contentView.upsert({ where: { contentItemId_studentId: { contentItemId: c.id, studentId: ctx.user.studentId } }, update: {}, create: { contentItemId: c.id, studentId: ctx.user.studentId } });
}

/** Student progress = viewed released items ÷ released items (M8). */
export async function contentProgress(ctx: UserCtx, groupId: string) {
  const items = await listGroupContent(ctx, groupId);
  const viewed = items.filter((i) => Array.isArray(i.views) && i.views.length > 0).length;
  return { total: items.length, viewed, ratio: items.length ? viewed / items.length : 0 };
}

export async function pendingContent(ctx: UserCtx) {
  assertCan(ctx.user, 'content', 'approve');
  return ctx.db.contentItem.findMany({
    where: { AND: [scopeWhere(ctx.user, 'content', 'content'), { status: 'PENDING' }] },
    include: { group: { select: { code: true } }, sessionPlan: { select: { order: true, titleAr: true, titleEn: true } } },
    orderBy: { submittedAt: 'asc' },
    take: 100,
  });
}
