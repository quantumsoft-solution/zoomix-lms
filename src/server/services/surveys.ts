/**
 * M17 Instructor surveys. OWNS: SurveyTemplate, SurveyRound, SurveyResponse.
 * Head: templates + rounds (auto at mid/end of a level). Student: one response per round. Results are anonymous
 * aggregates and only shown once there are ≥ 3 responses (docs/05). Feeds the KPI "feedback" indicator.
 */
import type { Prisma } from '@prisma/client';
import type { UserCtx } from '../ctx';
import type { Tx } from '../db/prisma';
import { assertCan, ForbiddenError, NotFoundError } from '../auth/permissions';
import { scopeWhere } from '../auth/scope';
import { audit } from '../audit/audit';
import { DomainError } from '../core/errors';
import { notify } from './notifications';

export const OWNS = ['surveyTemplate', 'surveyRound', 'surveyResponse'] as const;
export const MIN_RESPONSES = 3;

export interface SurveyQuestion {
  id: string;
  type: 'RATING' | 'COMMENT';
  textAr: string;
  textEn: string;
}

/** Pure: validate one response against the template. */
export function validateAnswers(questions: SurveyQuestion[], answers: Record<string, unknown>) {
  const out: Record<string, number | string> = {};
  for (const q of questions) {
    const v = answers[q.id];
    if (q.type === 'RATING') {
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 5) return null;
      out[q.id] = v;
    } else if (typeof v === 'string' && v.trim()) out[q.id] = v.trim().slice(0, 1000);
  }
  return out;
}

/** Pure: anonymous aggregates; hidden below the threshold. */
export function aggregate(questions: SurveyQuestion[], responses: Record<string, unknown>[], min = MIN_RESPONSES) {
  if (responses.length < min) return { count: responses.length, hidden: true as const };
  const perQuestion = questions.map((q) => {
    if (q.type === 'RATING') {
      const xs = responses.map((r) => r[q.id]).filter((v): v is number => typeof v === 'number');
      const dist = [1, 2, 3, 4, 5].map((n) => xs.filter((x) => x === n).length);
      return { id: q.id, type: q.type, avg: xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 100) / 100 : null, dist };
    }
    return { id: q.id, type: q.type, comments: responses.map((r) => r[q.id]).filter((v): v is string => typeof v === 'string').sort() }; // sorted → no submission-order linkage
  });
  const ratings = perQuestion.filter((p) => 'avg' in p && p.avg !== null).map((p) => (p as { avg: number }).avg);
  return { count: responses.length, hidden: false as const, overall: ratings.length ? Math.round((ratings.reduce((s, x) => s + x, 0) / ratings.length) * 100) / 100 : null, perQuestion };
}

export async function listTemplates(ctx: UserCtx) {
  assertCan(ctx.user, 'surveys', 'view');
  return ctx.db.surveyTemplate.findMany({ orderBy: { createdAt: 'desc' }, include: { _count: { select: { rounds: true } } }, take: 100 });
}

export async function saveTemplate(ctx: UserCtx, input: { id?: string; title: string; questions: SurveyQuestion[]; isActive: boolean }) {
  assertCan(ctx.user, 'surveys', input.id ? 'update' : 'create');
  if (!input.questions.some((q) => q.type === 'RATING')) throw new DomainError('validation');
  return ctx.tx(async (tx) => {
    const data = { title: input.title, questions: input.questions as unknown as Prisma.InputJsonValue, isActive: input.isActive };
    const t = input.id ? await tx.surveyTemplate.update({ where: { id: input.id }, data }) : await tx.surveyTemplate.create({ data });
    await audit(tx, { actor: ctx.user, module: 'surveys', action: input.id ? 'survey.template.update' : 'survey.template.create', entityType: 'SurveyTemplate', entityId: t.id, after: { title: t.title, questions: input.questions.length }, meta: ctx.meta });
    return { id: t.id };
  });
}

async function createRoundTx(tx: Tx, input: { templateId: string; groupId: string; opensAt: Date; closesAt: Date }) {
  const r = await tx.surveyRound.create({ data: input });
  const students = await tx.enrollment.findMany({ where: { groupId: input.groupId, status: 'ACTIVE' }, select: { student: { select: { userId: true } } }, take: 500 });
  for (const s of students) await notify(tx, { userId: s.student.userId, type: 'survey.open', title: '', data: { roundId: r.id } });
  return r;
}

export async function createRound(ctx: UserCtx, input: { templateId: string; groupId: string; opensAt: Date; closesAt: Date }) {
  assertCan(ctx.user, 'surveys', 'create');
  if (input.closesAt <= input.opensAt) throw new DomainError('validation');
  return ctx.tx(async (tx) => {
    const g = await tx.group.findFirst({ where: { AND: [scopeWhere(ctx.user, 'surveys', 'group'), { id: input.groupId }] } });
    if (!g || !(await tx.surveyTemplate.findFirst({ where: { id: input.templateId, isActive: true } }))) throw new NotFoundError();
    const r = await createRoundTx(tx, input);
    await audit(tx, { actor: ctx.user, module: 'surveys', action: 'survey.round.create', entityType: 'SurveyRound', entityId: r.id, after: { groupId: g.id }, meta: ctx.meta });
    return { id: r.id };
  });
}

/** Daily: open a round at mid-level and at the end of each running group (active default template). Idempotent. */
export async function autoRoundsTx(tx: Tx) {
  const template = await tx.surveyTemplate.findFirst({ where: { isActive: true }, orderBy: { createdAt: 'asc' } });
  if (!template) return 0;
  const groups = await tx.group.findMany({ where: { status: 'RUNNING' }, include: { sessions: { select: { status: true } }, surveyRounds: { select: { id: true } } }, take: 1000 });
  let made = 0;
  for (const g of groups) {
    const held = g.sessions.filter((s) => s.status === 'HELD').length;
    const total = g.sessions.filter((s) => s.status !== 'CANCELLED').length;
    const due = (held >= Math.ceil(total / 2) ? 1 : 0) + (held >= total && total > 0 ? 1 : 0);
    if (g.surveyRounds.length >= due) continue;
    const now = new Date();
    await createRoundTx(tx, { templateId: template.id, groupId: g.id, opensAt: now, closesAt: new Date(now.getTime() + 7 * 86400_000) });
    made++;
  }
  return made;
}

export async function listRounds(ctx: UserCtx) {
  assertCan(ctx.user, 'surveys', 'view');
  return ctx.db.surveyRound.findMany({ where: scopeWhere(ctx.user, 'surveys', 'surveyRound'), include: { template: { select: { title: true } }, group: { select: { code: true, instructor: { select: { instructorProfile: { select: { nameAr: true, nameEn: true } } } } } }, _count: { select: { responses: true } } }, orderBy: { opensAt: 'desc' }, take: 200 });
}

/** Aggregated results — never individual responses or student identities. */
export async function roundResults(ctx: UserCtx, roundId: string) {
  assertCan(ctx.user, 'surveys', 'view');
  if (ctx.user.role === 'STUDENT') throw new ForbiddenError();
  const r = await ctx.db.surveyRound.findFirst({ where: { AND: [scopeWhere(ctx.user, 'surveys', 'surveyRound'), { id: roundId }] }, include: { template: true, group: { select: { code: true } }, responses: { select: { answers: true } } } });
  if (!r) throw new NotFoundError();
  const questions = r.template.questions as unknown as SurveyQuestion[];
  return { round: { id: r.id, groupCode: r.group.code, title: r.template.title, opensAt: r.opensAt, closesAt: r.closesAt }, questions, result: aggregate(questions, r.responses.map((x) => x.answers as Record<string, unknown>)) };
}

/** Student: open rounds not yet answered. */
export async function myOpenSurveys(ctx: UserCtx) {
  assertCan(ctx.user, 'surveys', 'submit');
  const sid = ctx.user.studentId;
  if (!sid) throw new ForbiddenError();
  const now = new Date();
  return ctx.db.surveyRound.findMany({
    where: { AND: [scopeWhere(ctx.user, 'surveys', 'surveyRound'), { opensAt: { lte: now }, closesAt: { gte: now }, responses: { none: { studentId: sid } }, group: { enrollments: { some: { studentId: sid, status: 'ACTIVE' } } } }] },
    include: { template: true, group: { select: { code: true, instructor: { select: { instructorProfile: { select: { nameAr: true, nameEn: true } } } } } } },
    take: 20,
  });
}

export async function submitSurvey(ctx: UserCtx, input: { roundId: string; answers: Record<string, unknown> }) {
  assertCan(ctx.user, 'surveys', 'submit');
  const sid = ctx.user.studentId;
  if (!sid) throw new ForbiddenError();
  return ctx.tx(async (tx) => {
    const now = new Date();
    const r = await tx.surveyRound.findFirst({ where: { id: input.roundId, opensAt: { lte: now }, closesAt: { gte: now }, group: { enrollments: { some: { studentId: sid, status: 'ACTIVE' } } } }, include: { template: true } });
    if (!r) throw new NotFoundError();
    const clean = validateAnswers(r.template.questions as unknown as SurveyQuestion[], input.answers);
    if (!clean) throw new DomainError('validation');
    if (await tx.surveyResponse.findFirst({ where: { roundId: r.id, studentId: sid } })) throw new DomainError('alreadySubmitted', {}, 409);
    await tx.surveyResponse.create({ data: { roundId: r.id, studentId: sid, answers: clean } });
  });
}
