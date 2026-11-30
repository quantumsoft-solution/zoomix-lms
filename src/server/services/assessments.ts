/**
 * M9 Assignments & exams. OWNS: Assignment, Submission, Exam, Question, ExamAttempt, Answer.
 * Scores flow into GradeEntry as DRAFT (grades.ts owns approval). Students never see a score or correct
 * answers before the grade is APPROVED (M9 AC).
 */
import type { Tx } from '../db/prisma';
import { randomInt } from 'node:crypto';
import type { Prisma, QuestionType } from '@prisma/client';
import type { UserCtx } from '../ctx';
import { assertCan, ForbiddenError, NotFoundError } from '../auth/permissions';
import { scopeWhere } from '../auth/scope';
import { audit } from '../audit/audit';
import { DomainError } from '../core/errors';
import { withIdempotency } from '../core/idempotency';
import { notify } from './notifications';
import { upsertDraftGradeTx } from './grades';

export const OWNS = ['assignment', 'submission', 'exam', 'question', 'examAttempt', 'answer'] as const;

/* ───────────── pure helpers ───────────── */

/** Arabic/Latin normalization for SHORT answers: case, spaces, diacritics, alef/ta-marbuta/ya forms (M9). */
export function normalizeAnswer(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[ً-ْٰـ]/g, '') // tashkeel, superscript alef, tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export interface QuestionDef {
  id: string;
  type: QuestionType;
  points: number;
  correct: unknown;
}

/** Auto-score one answer; null = needs manual grading (essay). */
export function autoScore(q: QuestionDef, value: unknown): number | null {
  switch (q.type) {
    case 'MCQ_SINGLE':
      return value === q.correct ? q.points : 0;
    case 'TRUE_FALSE':
      return value === q.correct ? q.points : 0;
    case 'MCQ_MULTI': {
      const want = new Set((q.correct as string[]) ?? []);
      const got = new Set(Array.isArray(value) ? (value as string[]) : []);
      return want.size === got.size && [...want].every((x) => got.has(x)) ? q.points : 0;
    }
    case 'SHORT': {
      const accepted = ((q.correct as string[]) ?? []).map(normalizeAnswer);
      return typeof value === 'string' && accepted.includes(normalizeAnswer(value)) ? q.points : 0;
    }
    case 'ESSAY':
      return null;
  }
}

export function shuffled<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const latePercent = (raw: number, isLate: boolean, penaltyPercent: number) => (isLate ? raw * (1 - penaltyPercent / 100) : raw);

/* ───────────── assignments ───────────── */

export interface AssignmentInput {
  id?: string;
  groupId: string;
  sessionId?: string | null;
  title: string;
  instructions: string;
  dueAt: Date;
  maxScore: number;
  allowLate: boolean;
  latePenaltyPercent: number;
  gradeComponentKey: string;
  attachments?: { key: string; name: string; size: number; mime: string }[];
}

async function ownGroup(ctx: UserCtx, groupId: string) {
  const g = await ctx.db.group.findFirst({ where: { AND: [scopeWhere(ctx.user, 'assessments', 'group'), { id: groupId }] } });
  if (!g) throw new NotFoundError();
  return g;
}

export async function saveAssignment(ctx: UserCtx, input: AssignmentInput) {
  assertCan(ctx.user, 'assessments', input.id ? 'update' : 'create');
  const g = await ownGroup(ctx, input.groupId);
  const scheme = g.gradeSchemeSnapshot as unknown as { key: string }[];
  if (!scheme.some((c) => c.key === input.gradeComponentKey)) throw new DomainError('validation');
  return ctx.tx(async (tx) => {
    const data = { title: input.title, instructions: input.instructions, dueAt: input.dueAt, maxScore: input.maxScore, allowLate: input.allowLate, latePenaltyPercent: input.latePenaltyPercent, gradeComponentKey: input.gradeComponentKey, sessionId: input.sessionId ?? null, attachments: (input.attachments ?? []) as Prisma.InputJsonValue };
    if (!input.id) {
      const a = await tx.assignment.create({ data: { ...data, groupId: g.id, createdById: ctx.user.id } });
      await audit(tx, { actor: ctx.user, module: 'assessments', action: 'assignment.create', entityType: 'Assignment', entityId: a.id, after: { title: a.title }, meta: ctx.meta });
      return { id: a.id };
    }
    const cur = await tx.assignment.findFirst({ where: { AND: [scopeWhere(ctx.user, 'assessments', 'assignment'), { id: input.id }] } });
    if (!cur) throw new NotFoundError();
    await tx.assignment.update({ where: { id: cur.id }, data });
    return { id: cur.id };
  });
}

export async function publishAssignment(ctx: UserCtx, id: string) {
  assertCan(ctx.user, 'assessments', 'update');
  return ctx.tx(async (tx) => {
    const a = await tx.assignment.findFirst({ where: { AND: [scopeWhere(ctx.user, 'assessments', 'assignment'), { id, status: 'DRAFT' }] } });
    if (!a) throw new NotFoundError();
    await tx.assignment.update({ where: { id }, data: { status: 'PUBLISHED' } });
    const students = await tx.enrollment.findMany({ where: { groupId: a.groupId, status: 'ACTIVE' }, select: { student: { select: { userId: true } } }, take: 500 });
    for (const s of students) await notify(tx, { userId: s.student.userId, type: 'assignment.published', title: a.title, data: { assignmentId: a.id } });
  });
}

/** Student submission (J-S4): late flag; rejected after due if !allowLate; resubmit until graded. */
export async function submitAssignment(ctx: UserCtx, input: { assignmentId: string; text?: string; link?: string; files?: { key: string; name: string; size: number; mime: string }[]; idempotencyKey?: string }) {
  assertCan(ctx.user, 'assessments', 'submit');
  if (!ctx.user.studentId) throw new ForbiddenError();
  if (!input.text?.trim() && !input.link && !input.files?.length) throw new DomainError('validation');
  for (const f of input.files ?? []) if (!f.key.startsWith(`${ctx.academyId}/submissions/`)) throw new ForbiddenError();
  return ctx.tx((tx) =>
    withIdempotency(tx, input.idempotencyKey, 'assessments.submit', async () => {
      const a = await tx.assignment.findFirst({ where: { AND: [scopeWhere(ctx.user, 'assessments', 'assignment'), { id: input.assignmentId, status: 'PUBLISHED' }] } });
      if (!a) throw new NotFoundError();
      const isLate = Date.now() > a.dueAt.getTime();
      if (isLate && !a.allowLate) throw new DomainError('deadlinePassed', {}, 409);
      const existing = await tx.submission.findFirst({ where: { assignmentId: a.id, studentId: ctx.user.studentId! } });
      if (existing?.gradedAt) throw new DomainError('alreadyGraded', {}, 409);
      const data = { text: input.text ?? null, link: input.link ?? null, files: (input.files ?? []) as Prisma.InputJsonValue, submittedAt: new Date(), isLate };
      const sub = existing ? await tx.submission.update({ where: { id: existing.id }, data }) : await tx.submission.create({ data: { ...data, assignmentId: a.id, studentId: ctx.user.studentId! } });
      return { submissionId: sub.id, isLate };
    }),
  );
}

export async function gradeSubmission(ctx: UserCtx, input: { submissionId: string; score: number; feedback?: string }) {
  assertCan(ctx.user, 'assessments', 'grade');
  return ctx.tx(async (tx) => {
    const sub = await tx.submission.findFirst({ where: { id: input.submissionId, assignment: scopeWhere(ctx.user, 'assessments', 'assignment') }, include: { assignment: true } });
    if (!sub) throw new NotFoundError();
    if (input.score < 0 || input.score > sub.assignment.maxScore) throw new DomainError('validation');
    await tx.submission.update({ where: { id: sub.id }, data: { score: input.score, feedback: input.feedback ?? null, gradedById: ctx.user.id, gradedAt: new Date() } });
    const pct = latePercent((input.score / sub.assignment.maxScore) * 100, sub.isLate, sub.assignment.latePenaltyPercent);
    await upsertDraftGradeTx(tx, { groupId: sub.assignment.groupId, studentId: sub.studentId, componentKey: sub.assignment.gradeComponentKey, sourceType: 'ASSIGNMENT', sourceId: sub.assignment.id, scorePercent: pct, enteredById: ctx.user.id });
    await audit(tx, { actor: ctx.user, module: 'assessments', action: 'submission.grade', entityType: 'Submission', entityId: sub.id, after: { score: input.score, percent: pct }, meta: ctx.meta });
  });
}

/* ───────────── exams ───────────── */

export interface QuestionInput {
  type: QuestionType;
  text: string;
  options?: { id: string; text: string }[];
  correct?: unknown;
  points: number;
}

export async function saveExam(ctx: UserCtx, input: { id?: string; groupId: string; title: string; instructions?: string; opensAt: Date; closesAt: Date; durationMinutes: number; attempts: number; shuffle: boolean; gradeComponentKey: string; questions: QuestionInput[] }) {
  assertCan(ctx.user, 'assessments', input.id ? 'update' : 'create');
  if (input.closesAt <= input.opensAt || !input.questions.length) throw new DomainError('validation');
  const g = await ownGroup(ctx, input.groupId);
  return ctx.tx(async (tx) => {
    const maxScore = input.questions.reduce((s, q) => s + q.points, 0);
    const data = { title: input.title, instructions: input.instructions ?? null, opensAt: input.opensAt, closesAt: input.closesAt, durationMinutes: input.durationMinutes, attempts: input.attempts, shuffle: input.shuffle, gradeComponentKey: input.gradeComponentKey, maxScore };
    let examId = input.id;
    if (examId) {
      const cur = await tx.exam.findFirst({ where: { AND: [scopeWhere(ctx.user, 'assessments', 'exam'), { id: examId }] }, include: { _count: { select: { examAttempts: true } } } });
      if (!cur) throw new NotFoundError();
      if (cur._count.examAttempts > 0) throw new DomainError('examStarted', {}, 409);
      await tx.exam.update({ where: { id: examId }, data });
      await tx.question.deleteMany({ where: { examId } });
    } else {
      examId = (await tx.exam.create({ data: { ...data, groupId: g.id, createdById: ctx.user.id } })).id;
    }
    for (const [i, q] of input.questions.entries()) {
      await tx.question.create({ data: { examId, type: q.type, text: q.text, options: (q.options ?? []) as Prisma.InputJsonValue, correct: (q.correct ?? null) as Prisma.InputJsonValue, points: q.points, order: i + 1 } });
    }
    await audit(tx, { actor: ctx.user, module: 'assessments', action: input.id ? 'exam.update' : 'exam.create', entityType: 'Exam', entityId: examId, after: { title: input.title, questions: input.questions.length }, meta: ctx.meta });
    return { id: examId };
  });
}

export async function publishExam(ctx: UserCtx, id: string) {
  assertCan(ctx.user, 'assessments', 'update');
  return ctx.tx(async (tx) => {
    const e = await tx.exam.findFirst({ where: { AND: [scopeWhere(ctx.user, 'assessments', 'exam'), { id, status: 'DRAFT' }] } });
    if (!e) throw new NotFoundError();
    await tx.exam.update({ where: { id }, data: { status: 'PUBLISHED' } });
    const students = await tx.enrollment.findMany({ where: { groupId: e.groupId, status: 'ACTIVE' }, select: { student: { select: { userId: true } } }, take: 500 });
    for (const s of students) await notify(tx, { userId: s.student.userId, type: 'exam.published', title: e.title, data: { examId: e.id } });
  });
}

/** Student view of questions — never includes `correct`. */
const publicQuestion = (q: { id: string; type: QuestionType; text: string; options: unknown; points: number }) => ({ id: q.id, type: q.type, text: q.text, options: q.options as { id: string; text: string }[], points: q.points });

export async function startAttempt(ctx: UserCtx, examId: string) {
  assertCan(ctx.user, 'assessments', 'submit');
  const sid = ctx.user.studentId;
  if (!sid) throw new ForbiddenError();
  return ctx.tx(async (tx) => {
    const e = await tx.exam.findFirst({ where: { AND: [scopeWhere(ctx.user, 'assessments', 'exam'), { id: examId, status: 'PUBLISHED' }] }, include: { questions: { orderBy: { order: 'asc' } } } });
    if (!e) throw new NotFoundError();
    const now = new Date();
    if (now < e.opensAt || now > e.closesAt) throw new DomainError('examClosed', {}, 409);
    const open = await tx.examAttempt.findFirst({ where: { examId, studentId: sid, status: 'IN_PROGRESS' } });
    if (open && open.expiresAt > now) return { attemptId: open.id };
    if (open) await finalizeAttempt(tx, open.id);
    const used = await tx.examAttempt.count({ where: { examId, studentId: sid } });
    if (used >= e.attempts) throw new DomainError('noAttemptsLeft', {}, 409);
    const order = e.shuffle ? shuffled(e.questions.map((q) => q.id)) : e.questions.map((q) => q.id);
    const expiresAt = new Date(Math.min(now.getTime() + e.durationMinutes * 60_000, e.closesAt.getTime()));
    const a = await tx.examAttempt.create({ data: { examId, studentId: sid, expiresAt, questionOrder: order } });
    return { attemptId: a.id };
  });
}

/** Attempt for the player: server timer, ordered questions without answers, saved values. */
export async function getAttempt(ctx: UserCtx, attemptId: string) {
  assertCan(ctx.user, 'assessments', 'submit');
  const sid = ctx.user.studentId;
  const a = await ctx.db.examAttempt.findFirst({ where: { id: attemptId, studentId: sid ?? '__none__' }, include: { exam: { include: { questions: true } }, answers: true } });
  if (!a) throw new NotFoundError();
  if (a.status === 'IN_PROGRESS' && a.expiresAt <= new Date()) {
    await ctx.tx((tx) => finalizeAttempt(tx, a.id));
    return { ...(await getAttemptSummary(ctx, attemptId)), questions: [] };
  }
  const byId = new Map(a.exam.questions.map((q) => [q.id, q]));
  return {
    attemptId: a.id,
    examTitle: a.exam.title,
    status: a.status,
    expiresAt: a.expiresAt.toISOString(),
    questions: (a.questionOrder as string[]).map((id) => byId.get(id)).filter(Boolean).map((q) => publicQuestion(q!)),
    answers: Object.fromEntries(a.answers.map((x) => [x.questionId, x.value])),
  };
}

async function getAttemptSummary(ctx: UserCtx, attemptId: string) {
  const a = await ctx.db.examAttempt.findFirstOrThrow({ where: { id: attemptId }, include: { exam: true } });
  return { attemptId: a.id, examTitle: a.exam.title, status: a.status, expiresAt: a.expiresAt.toISOString(), answers: {} };
}

/** Autosave one answer (only while the server timer runs). */
export async function saveAnswer(ctx: UserCtx, input: { attemptId: string; questionId: string; value: unknown }) {
  assertCan(ctx.user, 'assessments', 'submit');
  const sid = ctx.user.studentId;
  return ctx.tx(async (tx) => {
    const a = await tx.examAttempt.findFirst({ where: { id: input.attemptId, studentId: sid ?? '__none__' } });
    if (!a) throw new NotFoundError();
    if (a.status !== 'IN_PROGRESS' || a.expiresAt <= new Date()) {
      await finalizeAttempt(tx, a.id);
      throw new DomainError('attemptExpired', {}, 409);
    }
    if (!(a.questionOrder as string[]).includes(input.questionId)) throw new NotFoundError();
    await tx.answer.upsert({ where: { attemptId_questionId: { attemptId: a.id, questionId: input.questionId } }, update: { value: input.value as Prisma.InputJsonValue }, create: { attemptId: a.id, questionId: input.questionId, value: input.value as Prisma.InputJsonValue } });
  });
}

export async function submitAttempt(ctx: UserCtx, attemptId: string) {
  assertCan(ctx.user, 'assessments', 'submit');
  const sid = ctx.user.studentId;
  return ctx.tx(async (tx) => {
    const a = await tx.examAttempt.findFirst({ where: { id: attemptId, studentId: sid ?? '__none__' } });
    if (!a) throw new NotFoundError();
    await finalizeAttempt(tx, a.id);
  });
}

/** Close an attempt: auto-score objective questions; essays go to the manual queue. Idempotent. */
async function finalizeAttempt(tx: Prisma.TransactionClient, attemptId: string) {
  const a = await tx.examAttempt.findFirstOrThrow({ where: { id: attemptId }, include: { exam: { include: { questions: true, group: true } }, answers: true } });
  if (a.status !== 'IN_PROGRESS') return;
  let auto = 0;
  let manualPending = false;
  for (const q of a.exam.questions) {
    const ans = a.answers.find((x) => x.questionId === q.id);
    const s = autoScore({ id: q.id, type: q.type, points: q.points, correct: q.correct }, ans?.value);
    if (s === null) {
      if (ans) manualPending = true;
      continue;
    }
    auto += s;
    if (ans) await tx.answer.update({ where: { id: ans.id }, data: { awardedPoints: s } });
  }
  await tx.examAttempt.update({ where: { id: a.id }, data: { status: manualPending ? 'SUBMITTED' : 'GRADED', submittedAt: new Date(), autoScore: auto, totalScore: manualPending ? null : auto } });
  if (!manualPending) await writeExamGrade(tx, a.exam, a.studentId, a.exam.group.instructorId ?? a.exam.createdById);
}

async function writeExamGrade(tx: Prisma.TransactionClient, exam: { id: string; groupId: string; maxScore: number; gradeComponentKey: string }, studentId: string, enteredById: string) {
  // best graded attempt counts
  const best = await tx.examAttempt.findFirst({ where: { examId: exam.id, studentId, status: 'GRADED' }, orderBy: { totalScore: 'desc' } });
  if (!best || best.totalScore == null) return;
  await upsertDraftGradeTx(tx, { groupId: exam.groupId, studentId, componentKey: exam.gradeComponentKey, sourceType: 'EXAM', sourceId: exam.id, scorePercent: (best.totalScore / exam.maxScore) * 100, enteredById });
}

/** Instructor manual grading of essay answers (J-I5 manual queue). */
export async function gradeEssays(ctx: UserCtx, input: { attemptId: string; scores: { answerId: string; points: number; feedback?: string }[] }) {
  assertCan(ctx.user, 'assessments', 'grade');
  return ctx.tx(async (tx) => {
    const a = await tx.examAttempt.findFirst({ where: { id: input.attemptId, exam: scopeWhere(ctx.user, 'assessments', 'exam') }, include: { exam: { include: { questions: true } }, answers: true } });
    if (!a) throw new NotFoundError();
    if (a.status !== 'SUBMITTED') throw new DomainError('invalidTransition', { from: a.status, to: 'GRADED' }, 409);
    for (const s of input.scores) {
      const ans = a.answers.find((x) => x.id === s.answerId);
      const q = ans && a.exam.questions.find((x) => x.id === ans.questionId);
      if (!ans || !q || q.type !== 'ESSAY' || s.points < 0 || s.points > q.points) throw new DomainError('validation');
      await tx.answer.update({ where: { id: ans.id }, data: { awardedPoints: s.points, feedback: s.feedback ?? null } });
    }
    const essays = a.answers.filter((x) => a.exam.questions.find((q) => q.id === x.questionId)?.type === 'ESSAY');
    const fresh = await tx.answer.findMany({ where: { id: { in: essays.map((x) => x.id) } } });
    if (fresh.some((x) => x.awardedPoints == null)) return { complete: false };
    const manual = fresh.reduce((s, x) => s + (x.awardedPoints ?? 0), 0);
    await tx.examAttempt.update({ where: { id: a.id }, data: { manualScore: manual, totalScore: (a.autoScore ?? 0) + manual, status: 'GRADED' } });
    await writeExamGrade(tx, a.exam, a.studentId, ctx.user.id);
    await audit(tx, { actor: ctx.user, module: 'assessments', action: 'exam.grade_essays', entityType: 'ExamAttempt', entityId: a.id, after: { manual }, meta: ctx.meta });
    return { complete: true };
  });
}

/** Student's assessments list with own state; score shown ONLY when the grade entry is APPROVED. */
export async function myAssessments(ctx: UserCtx) {
  assertCan(ctx.user, 'assessments', 'view');
  const sid = ctx.user.studentId;
  if (!sid) throw new ForbiddenError();
  const [assignments, exams, approved] = await Promise.all([
    ctx.db.assignment.findMany({ where: scopeWhere(ctx.user, 'assessments', 'assignment'), include: { group: { select: { code: true } }, submissions: { where: { studentId: sid }, select: { submittedAt: true, isLate: true, gradedAt: true, feedback: true } } }, orderBy: { dueAt: 'asc' }, take: 200 }),
    ctx.db.exam.findMany({ where: scopeWhere(ctx.user, 'assessments', 'exam'), include: { group: { select: { code: true } }, examAttempts: { where: { studentId: sid }, select: { id: true, status: true } } }, orderBy: { opensAt: 'asc' }, take: 200 }),
    ctx.db.gradeEntry.findMany({ where: scopeWhere(ctx.user, 'grades', 'gradeEntry'), select: { sourceId: true, scorePercent: true }, take: 2000 }),
  ]);
  const scoreOf = new Map(approved.map((g) => [g.sourceId, g.scorePercent]));
  return {
    assignments: assignments.map((a) => ({ ...a, mine: a.submissions[0] ?? null, approvedPercent: scoreOf.get(a.id) ?? null, feedback: scoreOf.has(a.id) ? (a.submissions[0]?.feedback ?? null) : null })),
    exams: exams.map((e) => ({ ...e, attemptsUsed: e.examAttempts.length, approvedPercent: scoreOf.get(e.id) ?? null })),
  };
}

/** Instructor: submissions of an assignment. */
export async function assignmentSubmissions(ctx: UserCtx, assignmentId: string) {
  assertCan(ctx.user, 'assessments', 'view');
  const a = await ctx.db.assignment.findFirst({ where: { AND: [scopeWhere(ctx.user, 'assessments', 'assignment'), { id: assignmentId }] }, include: { submissions: { include: { student: { select: { nameAr: true, nameEn: true } } }, orderBy: { submittedAt: 'asc' } } } });
  if (!a) throw new NotFoundError();
  return a;
}

/** PDPL erasure: drop the student's free text, links and uploaded files from submissions (scores stay). */
export async function redactStudentWorkTx(tx: Tx, studentProfileId: string) {
  const subs = await tx.submission.findMany({ where: { studentId: studentProfileId }, select: { files: true }, take: 10_000 });
  const keys = subs.flatMap((s) => ((s.files as { key?: string }[] | null) ?? []).map((f) => f.key).filter((k): k is string => !!k));
  await tx.submission.updateMany({ where: { studentId: studentProfileId }, data: { text: null, link: null, files: [] } });
  return keys;
}
