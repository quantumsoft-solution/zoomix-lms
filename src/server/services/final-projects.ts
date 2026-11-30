/**
 * M10 Final projects. OWNS: FinalProjectSubmission, FinalProjectEvaluation.
 * Student submits (versioned, resubmit until evaluated) → instructor evaluates on the rubric → head approves
 * (writes an APPROVED FINAL_PROJECT grade) or returns (student may resubmit). Never self-approval.
 */
import type { Tx } from '../db/prisma';
import type { Prisma } from '@prisma/client';
import type { UserCtx } from '../ctx';
import { assertCan, assertNotSelfApproval, ForbiddenError, NotFoundError } from '../auth/permissions';
import { scopeWhere } from '../auth/scope';
import { audit } from '../audit/audit';
import { DomainError } from '../core/errors';
import { withIdempotency } from '../core/idempotency';
import { assertTransition, FINAL_PROJECT } from '../state/machines';
import { notify } from './notifications';
import { approvedFinalProjectGradeTx } from './grades';

export const OWNS = ['finalProjectSubmission', 'finalProjectEvaluation'] as const;

/** Pure rubric total: Σ(score/max × weight) / Σ weight × 100. */
export function rubricPercent(criteria: { id: string; maxScore: number; weight: number }[], scores: Record<string, number>): number {
  let sum = 0;
  let w = 0;
  for (const c of criteria) {
    const s = scores[c.id];
    if (s === undefined || s < 0 || s > c.maxScore) throw new Error(`score for ${c.id}`);
    sum += (s / c.maxScore) * c.weight;
    w += c.weight;
  }
  return w ? Math.round((sum / w) * 10000) / 100 : 0;
}

/** Student view (J-S6): brief, rubric, own submission & latest decision. */
export async function myFinalProjects(ctx: UserCtx) {
  assertCan(ctx.user, 'finalProjects', 'view');
  const sid = ctx.user.studentId;
  if (!sid) throw new ForbiddenError();
  const enrollments = await ctx.db.enrollment.findMany({
    where: { studentId: sid, status: { in: ['ACTIVE', 'COMPLETED'] } },
    include: { group: { include: { level: { include: { briefs: { include: { rubric: { include: { criteria: { orderBy: { order: 'asc' } } } } } } } } } } },
    take: 20,
  });
  const subs = await ctx.db.finalProjectSubmission.findMany({ where: scopeWhere(ctx.user, 'finalProjects', 'finalProjectSubmission'), include: { evaluations: { orderBy: { submittedAt: 'desc' }, take: 1 } }, take: 50 });
  return enrollments
    .filter((e) => e.group.level.briefs[0])
    .map((e) => {
      const sub = subs.find((s) => s.groupId === e.groupId) ?? null;
      const ev = sub?.evaluations[0];
      return {
        groupId: e.groupId,
        groupCode: e.group.code,
        deadline: e.group.finalProjectDeadline ?? (e.group.endDate ? new Date(e.group.endDate.getTime() + e.group.level.briefs[0].deadlineOffsetDays * 86400_000) : null),
        brief: e.group.level.briefs[0],
        submission: sub,
        // result is visible only once APPROVED (maker-checker)
        result: sub?.status === 'APPROVED' && ev ? { totalPercent: ev.totalPercent, passed: ev.passed, comments: ev.comments } : null,
        returnedComment: sub?.status === 'RETURNED' ? (ev?.headComment ?? null) : null,
      };
    });
}

export async function submitFinalProject(ctx: UserCtx, input: { groupId: string; link?: string; notes?: string; files?: { key: string; name: string; size: number; mime: string }[]; idempotencyKey?: string }) {
  assertCan(ctx.user, 'finalProjects', 'submit');
  const sid = ctx.user.studentId;
  if (!sid) throw new ForbiddenError();
  if (!input.link && !input.files?.length) throw new DomainError('validation');
  for (const f of input.files ?? []) if (!f.key.startsWith(`${ctx.academyId}/submissions/`)) throw new ForbiddenError();
  return ctx.tx((tx) =>
    withIdempotency(tx, input.idempotencyKey, 'fp.submit', async () => {
      const e = await tx.enrollment.findFirst({ where: { studentId: sid, groupId: input.groupId, status: 'ACTIVE' }, include: { group: { include: { level: { include: { briefs: true } } } } } });
      const brief = e?.group.level.briefs[0];
      if (!e || !brief) throw new NotFoundError();
      const cur = await tx.finalProjectSubmission.findFirst({ where: { groupId: input.groupId, studentId: sid } });
      const data = { files: (input.files ?? []) as Prisma.InputJsonValue, link: input.link ?? null, notes: input.notes ?? null, submittedAt: new Date() };
      if (!cur) {
        const s = await tx.finalProjectSubmission.create({ data: { ...data, groupId: input.groupId, briefId: brief.id, studentId: sid, version: 1, status: 'SUBMITTED' } });
        if (e.group.instructorId) await notify(tx, { userId: e.group.instructorId, type: 'fp.submitted', title: e.group.code, data: { submissionId: s.id } });
        return { id: s.id, version: 1 };
      }
      assertTransition(FINAL_PROJECT, cur.status, 'SUBMITTED'); // resubmit only before evaluation or after return
      const s = await tx.finalProjectSubmission.update({ where: { id: cur.id }, data: { ...data, status: 'SUBMITTED', version: { increment: 1 } } });
      return { id: s.id, version: s.version };
    }),
  );
}

/** Instructor evaluation on the rubric (J-I6). */
export async function evaluateFinalProject(ctx: UserCtx, input: { submissionId: string; scores: Record<string, number>; comments?: string }) {
  assertCan(ctx.user, 'finalProjects', 'grade');
  return ctx.tx(async (tx) => {
    const s = await tx.finalProjectSubmission.findFirst({
      where: { AND: [scopeWhere(ctx.user, 'finalProjects', 'finalProjectSubmission'), { id: input.submissionId }] },
      include: { brief: { include: { rubric: { include: { criteria: true } } } }, group: { include: { level: true } } },
    });
    if (!s) throw new NotFoundError();
    assertTransition(FINAL_PROJECT, s.status, 'EVALUATED');
    let total: number;
    try {
      total = rubricPercent(s.brief.rubric.criteria, input.scores);
    } catch {
      throw new DomainError('validation');
    }
    const pass = s.brief.rubric.passPercent ?? s.group.level.minFinalGradePercent; // D10
    await tx.finalProjectEvaluation.create({ data: { submissionId: s.id, evaluatorId: ctx.user.id, scores: input.scores, totalPercent: total, comments: input.comments ?? null, passed: total >= pass } });
    await tx.finalProjectSubmission.update({ where: { id: s.id }, data: { status: 'EVALUATED' } });
    await audit(tx, { actor: ctx.user, module: 'finalProjects', action: 'fp.evaluate', entityType: 'FinalProjectSubmission', entityId: s.id, after: { total, passed: total >= pass }, meta: ctx.meta });
    const heads = (await tx.user.findMany({ where: { role: 'HEAD_INSTRUCTOR', isActive: true }, select: { id: true }, take: 20 })).map((u) => u.id);
    for (const h of heads) await notify(tx, { userId: h, type: 'fp.evaluated', title: s.group.code, data: { submissionId: s.id } });
    return { totalPercent: total, passed: total >= pass };
  });
}

/** Head decision (J-H1). Approval writes the FINAL_PROJECT grade as APPROVED. */
export async function decideFinalProject(ctx: UserCtx, input: { submissionId: string; approve: boolean; comment?: string }) {
  assertCan(ctx.user, 'finalProjects', input.approve ? 'approve' : 'reject');
  if (!input.approve && !input.comment?.trim()) throw new DomainError('reasonRequired');
  return ctx.tx(async (tx) => {
    const s = await tx.finalProjectSubmission.findFirst({
      where: { AND: [scopeWhere(ctx.user, 'finalProjects', 'finalProjectSubmission'), { id: input.submissionId }] },
      include: { evaluations: { orderBy: { submittedAt: 'desc' }, take: 1 }, group: true, student: true },
    });
    if (!s) throw new NotFoundError();
    const ev = s.evaluations[0];
    if (!ev) throw new DomainError('invalidTransition', { from: s.status, to: 'APPROVED' }, 409);
    assertNotSelfApproval(ctx.user, ev.evaluatorId);
    assertTransition(FINAL_PROJECT, s.status, input.approve ? 'APPROVED' : 'RETURNED');
    await tx.finalProjectEvaluation.update({ where: { id: ev.id }, data: { headReviewerId: ctx.user.id, headDecision: input.approve ? 'APPROVED' : 'RETURNED', headComment: input.comment ?? null, decidedAt: new Date() } });
    await tx.finalProjectSubmission.update({ where: { id: s.id }, data: { status: input.approve ? 'APPROVED' : 'RETURNED' } });
    if (input.approve) {
      const scheme = s.group.gradeSchemeSnapshot as unknown as { key: string; type: string }[];
      await approvedFinalProjectGradeTx(tx, { groupId: s.groupId, studentId: s.studentId, componentKey: scheme.find((c) => c.type === 'FINAL_PROJECT')?.key ?? 'finalProject', sourceId: 'final', scorePercent: ev.totalPercent, enteredById: ev.evaluatorId, approvedById: ctx.user.id });
    }
    await audit(tx, { actor: ctx.user, module: 'finalProjects', action: input.approve ? 'fp.approve' : 'fp.return', entityType: 'FinalProjectSubmission', entityId: s.id, after: { status: input.approve ? 'APPROVED' : 'RETURNED', total: ev.totalPercent }, reason: input.comment, meta: ctx.meta });
    await notify(tx, { userId: ev.evaluatorId, type: input.approve ? 'fp.approved' : 'fp.returned', title: s.group.code });
    await notify(tx, { userId: s.student.userId, type: input.approve ? 'fp.approved' : 'fp.returned', title: s.group.code });
  });
}

export async function groupFinalProjects(ctx: UserCtx, groupId: string) {
  assertCan(ctx.user, 'finalProjects', 'view');
  return ctx.db.finalProjectSubmission.findMany({
    where: { AND: [scopeWhere(ctx.user, 'finalProjects', 'finalProjectSubmission'), { groupId }] },
    include: { student: { select: { nameAr: true, nameEn: true } }, evaluations: { orderBy: { submittedAt: 'desc' }, take: 1 }, brief: { include: { rubric: { include: { criteria: { orderBy: { order: 'asc' } } } } } } },
    take: 500,
  });
}

export async function pendingFinalProjects(ctx: UserCtx) {
  assertCan(ctx.user, 'finalProjects', 'approve');
  return ctx.db.finalProjectSubmission.findMany({
    where: { AND: [scopeWhere(ctx.user, 'finalProjects', 'finalProjectSubmission'), { status: 'EVALUATED' }] },
    include: { student: { select: { nameAr: true, nameEn: true } }, group: { select: { code: true } }, evaluations: { orderBy: { submittedAt: 'desc' }, take: 1 }, brief: { include: { rubric: { include: { criteria: { orderBy: { order: 'asc' } } } } } } },
    take: 100,
  });
}

/** PDPL erasure: drop the student's final-project files, links and notes (evaluations stay). */
export async function redactStudentProjectsTx(tx: Tx, studentProfileId: string) {
  const subs = await tx.finalProjectSubmission.findMany({ where: { studentId: studentProfileId }, select: { files: true }, take: 1000 });
  const keys = subs.flatMap((s) => ((s.files as { key?: string }[] | null) ?? []).map((f) => f.key).filter((k): k is string => !!k));
  await tx.finalProjectSubmission.updateMany({ where: { studentId: studentProfileId }, data: { files: [], link: null, notes: null } });
  return keys;
}
