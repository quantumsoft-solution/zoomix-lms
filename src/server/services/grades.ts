/**
 * M11 Grades. OWNS: GradeEntry, GradeBatch.
 * Instructor enters (DRAFT) → submits a batch (SUBMITTED) → Head approves (APPROVED) or returns (RETURNED → DRAFT).
 * Students only ever read APPROVED entries (scope SELF on 'gradeEntry'). Admin edits after approval need a
 * reason, stay APPROVED and set amended=true (docs/02 §4).
 */
import type { GradeSourceType } from '@prisma/client';
import type { UserCtx } from '../ctx';
import type { Tx } from '../db/prisma';
import { assertCan, assertNotSelfApproval, ForbiddenError, NotFoundError } from '../auth/permissions';
import { scopeWhere } from '../auth/scope';
import { audit } from '../audit/audit';
import { DomainError } from '../core/errors';
import { getSettings } from '../settings';
import { notify } from './notifications';
import { attendanceRate } from './attendance';

export const OWNS = ['gradeEntry', 'gradeBatch'] as const;

export interface SchemeComponent {
  key: string;
  nameAr: string;
  nameEn: string;
  type: 'ASSIGNMENTS' | 'EXAMS' | 'FINAL_PROJECT' | 'ATTENDANCE' | 'PARTICIPATION';
  weight: number;
}

/**
 * Pure weighted total (M11 AC): each component = average of its item percents (0–100); components with no
 * data are excluded and the remaining weights re-scaled. Returns null if nothing counts.
 */
export function weightedTotal(scheme: SchemeComponent[], itemsByComponent: Record<string, number[]>): { total: number | null; components: Record<string, number | null> } {
  const components: Record<string, number | null> = {};
  let sum = 0;
  let weights = 0;
  for (const c of scheme) {
    const xs = itemsByComponent[c.key] ?? [];
    const avg = xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
    components[c.key] = avg;
    if (avg !== null) {
      sum += avg * c.weight;
      weights += c.weight;
    }
  }
  return { total: weights ? Math.round((sum / weights) * 100) / 100 : null, components };
}

/** Upsert a DRAFT entry for an assessment item (called by assessments / final projects in their tx). */
export async function upsertDraftGradeTx(
  tx: Tx,
  i: { groupId: string; studentId: string; componentKey: string; sourceType: GradeSourceType; sourceId: string; scorePercent: number; enteredById: string },
) {
  const cur = await tx.gradeEntry.findFirst({ where: { groupId: i.groupId, studentId: i.studentId, sourceType: i.sourceType, sourceId: i.sourceId } });
  const pct = Math.max(0, Math.min(100, Math.round(i.scorePercent * 100) / 100));
  if (!cur) return tx.gradeEntry.create({ data: { ...i, scorePercent: pct, status: 'DRAFT' } });
  if (cur.status === 'SUBMITTED' || cur.status === 'APPROVED') throw new DomainError('gradeLocked', {}, 409);
  return tx.gradeEntry.update({ where: { id: cur.id }, data: { scorePercent: pct, status: 'DRAFT', enteredById: i.enteredById, version: { increment: 1 } } });
}

/** Final project approval writes an APPROVED entry directly (M10: approved result → GradeEntry APPROVED). */
export async function approvedFinalProjectGradeTx(tx: Tx, i: { groupId: string; studentId: string; componentKey: string; sourceId: string; scorePercent: number; enteredById: string; approvedById: string }) {
  const cur = await tx.gradeEntry.findFirst({ where: { groupId: i.groupId, studentId: i.studentId, sourceType: 'FINAL_PROJECT', sourceId: i.sourceId } });
  const data = { scorePercent: i.scorePercent, status: 'APPROVED' as const, approvedById: i.approvedById, approvedAt: new Date(), enteredById: i.enteredById };
  if (cur) await tx.gradeEntry.update({ where: { id: cur.id }, data: { ...data, version: { increment: 1 } } });
  else await tx.gradeEntry.create({ data: { groupId: i.groupId, studentId: i.studentId, componentKey: i.componentKey, sourceType: 'FINAL_PROJECT', sourceId: i.sourceId, ...data } });
}

/** Gradebook for a group: students × items with status; weighted totals (attendance computed live — D44). */
export async function gradebook(ctx: UserCtx, groupId: string) {
  assertCan(ctx.user, 'grades', 'view');
  const g = await ctx.db.group.findFirst({ where: { AND: [scopeWhere(ctx.user, 'grades', 'group'), { id: groupId }] } });
  if (!g) throw new NotFoundError();
  const scheme = g.gradeSchemeSnapshot as unknown as SchemeComponent[];
  const settings = await getSettings(ctx.db, ctx.academyId);
  const [enrollments, entries, batches, assignments, exams] = await Promise.all([
    // a student sees only their own row (never classmates' names or grades)
    ctx.db.enrollment.findMany({ where: { groupId, status: { in: ['ACTIVE', 'COMPLETED'] }, ...(ctx.user.role === 'STUDENT' ? { studentId: ctx.user.studentId ?? '__none__' } : {}) }, include: { student: { select: { id: true, nameAr: true, nameEn: true } }, attendance: { select: { status: true } } }, orderBy: { student: { nameAr: 'asc' } }, take: 500 }),
    ctx.db.gradeEntry.findMany({ where: { AND: [scopeWhere(ctx.user, 'grades', 'gradeEntry'), { groupId }] }, take: 20000 }),
    ctx.db.gradeBatch.findMany({ where: { groupId }, orderBy: { submittedAt: 'desc' }, take: 200 }),
    ctx.db.assignment.findMany({ where: { groupId }, select: { id: true, title: true, gradeComponentKey: true }, take: 200 }),
    ctx.db.exam.findMany({ where: { groupId }, select: { id: true, title: true, gradeComponentKey: true }, take: 200 }),
  ]);
  const items = [
    ...assignments.map((a) => ({ sourceType: 'ASSIGNMENT' as const, sourceId: a.id, title: a.title, componentKey: a.gradeComponentKey })),
    ...exams.map((e) => ({ sourceType: 'EXAM' as const, sourceId: e.id, title: e.title, componentKey: e.gradeComponentKey })),
    ...(entries.some((e) => e.sourceType === 'FINAL_PROJECT') ? [{ sourceType: 'FINAL_PROJECT' as const, sourceId: 'final', title: 'Final project', componentKey: scheme.find((c) => c.type === 'FINAL_PROJECT')?.key ?? 'finalProject' }] : []),
  ];
  const attKey = scheme.find((c) => c.type === 'ATTENDANCE')?.key;
  const rows = enrollments.map((e) => {
    const mine = entries.filter((x) => x.studentId === e.studentId);
    const byComp: Record<string, number[]> = {};
    for (const x of mine) if (x.status === 'APPROVED' || ctx.user.role !== 'STUDENT') (byComp[x.componentKey] ??= []).push(x.scorePercent);
    const rate = attendanceRate(e.attendance, settings['attendance.excusedCountsAsPresent']);
    if (attKey && rate !== null) byComp[attKey] = [rate * 100];
    return {
      studentId: e.studentId,
      name: { ar: e.student.nameAr, en: e.student.nameEn },
      cells: Object.fromEntries(mine.map((x) => [`${x.sourceType}:${x.sourceType === 'FINAL_PROJECT' ? 'final' : x.sourceId}`, { id: x.id, score: x.scorePercent, status: x.status, amended: x.amended, version: x.version }])),
      total: weightedTotal(scheme, byComp),
    };
  });
  return { group: g, scheme, items, rows, batches };
}

/** Instructor: submit all DRAFT/RETURNED entries of one item as a batch for approval. */
export async function submitBatch(ctx: UserCtx, input: { groupId: string; sourceType: GradeSourceType; sourceId: string; title: string }) {
  assertCan(ctx.user, 'grades', 'submit');
  return ctx.tx(async (tx) => {
    const g = await tx.group.findFirst({ where: { AND: [scopeWhere(ctx.user, 'grades', 'group'), { id: input.groupId }] } });
    if (!g) throw new NotFoundError();
    const drafts = await tx.gradeEntry.findMany({ where: { groupId: g.id, sourceType: input.sourceType, sourceId: input.sourceId, status: { in: ['DRAFT', 'RETURNED'] } }, take: 1000 });
    if (!drafts.length) throw new DomainError('nothingToSubmit', {}, 409);
    const batch = await tx.gradeBatch.create({ data: { groupId: g.id, componentKey: drafts[0].componentKey, sourceType: input.sourceType, sourceId: input.sourceId, title: input.title.slice(0, 160), submittedById: ctx.user.id } });
    await tx.gradeEntry.updateMany({ where: { id: { in: drafts.map((d) => d.id) } }, data: { status: 'SUBMITTED', batchId: batch.id } });
    await audit(tx, { actor: ctx.user, module: 'grades', action: 'grades.submit', entityType: 'GradeBatch', entityId: batch.id, after: { entries: drafts.length, item: input.title }, meta: ctx.meta });
    const sup = g.instructorId ? (await tx.instructorProfile.findFirst({ where: { userId: g.instructorId } }))?.supervisorId : null;
    const heads = sup ? [sup] : (await tx.user.findMany({ where: { role: 'HEAD_INSTRUCTOR', isActive: true }, select: { id: true }, take: 20 })).map((u) => u.id);
    for (const h of heads) await notify(tx, { userId: h, type: 'grades.submitted', title: `${g.code} · ${input.title}`, data: { batchId: batch.id } });
    return { batchId: batch.id, entries: drafts.length };
  });
}

/** Head: approve or return a batch (comment required on return). Never the submitter's own batch. */
export async function decideBatch(ctx: UserCtx, input: { batchId: string; approve: boolean; comment?: string }) {
  assertCan(ctx.user, 'grades', input.approve ? 'approve' : 'reject');
  if (!input.approve && !input.comment?.trim()) throw new DomainError('reasonRequired');
  return ctx.tx(async (tx) => {
    const b = await tx.gradeBatch.findFirst({ where: { AND: [scopeWhere(ctx.user, 'grades', 'gradeBatch'), { id: input.batchId }] }, include: { entries: { select: { id: true, studentId: true, enteredById: true } }, group: true } });
    if (!b) throw new NotFoundError();
    if (b.status !== 'SUBMITTED') throw new DomainError('invalidTransition', { from: b.status, to: input.approve ? 'APPROVED' : 'RETURNED' }, 409);
    assertNotSelfApproval(ctx.user, b.submittedById);
    for (const e of b.entries) assertNotSelfApproval(ctx.user, e.enteredById);
    const status = input.approve ? 'APPROVED' : 'RETURNED';
    await tx.gradeBatch.update({ where: { id: b.id }, data: { status, decidedById: ctx.user.id, decidedAt: new Date(), headComment: input.comment ?? null } });
    await tx.gradeEntry.updateMany({ where: { batchId: b.id }, data: input.approve ? { status: 'APPROVED', approvedById: ctx.user.id, approvedAt: new Date() } : { status: 'RETURNED' } });
    await audit(tx, { actor: ctx.user, module: 'grades', action: input.approve ? 'grades.approve' : 'grades.return', entityType: 'GradeBatch', entityId: b.id, before: { status: 'SUBMITTED' }, after: { status, entries: b.entries.length }, reason: input.comment, meta: ctx.meta });
    await notify(tx, { userId: b.submittedById, type: input.approve ? 'grades.approved' : 'grades.returned', title: `${b.group.code} · ${b.title}`, data: { batchId: b.id } });
    if (input.approve) {
      const students = await tx.studentProfile.findMany({ where: { id: { in: b.entries.map((e) => e.studentId) } }, select: { userId: true }, take: 1000 });
      for (const s of students) await notify(tx, { userId: s.userId, type: 'grades.published', title: b.title });
    }
  });
}

/** Admin edit of an APPROVED grade: reason required, audited, stays APPROVED with amended=true. */
export async function adminAmendGrade(ctx: UserCtx, input: { entryId: string; scorePercent: number; version: number; reason: string }) {
  assertCan(ctx.user, 'grades', 'update');
  if (ctx.user.role !== 'ADMIN') throw new ForbiddenError();
  if (input.reason.trim().length < 3) throw new DomainError('reasonRequired');
  return ctx.tx(async (tx) => {
    const e = await tx.gradeEntry.findFirst({ where: { AND: [scopeWhere(ctx.user, 'grades', 'gradeEntry'), { id: input.entryId }] } });
    if (!e) throw new NotFoundError();
    if (e.status !== 'APPROVED') throw new DomainError('invalidTransition', { from: e.status, to: 'APPROVED' }, 409);
    const r = await tx.gradeEntry.updateMany({ where: { id: e.id, version: input.version }, data: { scorePercent: input.scorePercent, amended: true, version: { increment: 1 } } });
    if (r.count !== 1) throw new DomainError('conflict', {}, 409);
    await audit(tx, { actor: ctx.user, module: 'grades', action: 'grades.amend', entityType: 'GradeEntry', entityId: e.id, before: { scorePercent: e.scorePercent }, after: { scorePercent: input.scorePercent, amended: true }, reason: input.reason, meta: ctx.meta });
  });
}

export async function pendingBatches(ctx: UserCtx) {
  assertCan(ctx.user, 'grades', 'approve');
  return ctx.db.gradeBatch.findMany({
    where: { AND: [scopeWhere(ctx.user, 'grades', 'gradeBatch'), { status: 'SUBMITTED' }] },
    include: { group: { select: { code: true } }, entries: { select: { scorePercent: true, student: { select: { nameAr: true, nameEn: true } } } } },
    orderBy: { submittedAt: 'asc' },
    take: 100,
  });
}

/** Student's own approved grades (J-S5). */
export async function myGrades(ctx: UserCtx) {
  assertCan(ctx.user, 'grades', 'view');
  if (!ctx.user.studentId) throw new ForbiddenError();
  const enrollments = await ctx.db.enrollment.findMany({ where: { studentId: ctx.user.studentId, status: { in: ['ACTIVE', 'COMPLETED'] } }, select: { groupId: true }, take: 20 });
  return Promise.all(enrollments.map((e) => gradebook(ctx, e.groupId)));
}
