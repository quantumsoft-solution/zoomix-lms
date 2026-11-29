/**
 * M16 Instructor KPIs. OWNS: KpiDefinitionVersion, KpiCycle, KpiResult.
 * Only the Head defines (each save = new version) and reviews/publishes; instructors read their own PUBLISHED
 * results; Manager/Admin read. Peer group = level (program + level). Calculation is a job (docs/13).
 */
import type { Prisma, KpiCycleType } from '@prisma/client';
import type { UserCtx } from '../ctx';
import type { Tx } from '../db/prisma';
import { tenantTx } from '../db/prisma';
import { assertCan, NotFoundError } from '../auth/permissions';
import { scopeWhere } from '../auth/scope';
import { audit } from '../audit/audit';
import { DomainError } from '../core/errors';
import { handlers, tracked } from '../jobs/handlers';
import { startTrackedJob } from '../jobs/enqueue';
import { getSettings } from '../settings';
import { notify } from './notifications';
import { attendanceRate } from './attendance';
import { weightedTotal, type SchemeComponent } from './grades';
import * as K from './kpi-calc';

export const OWNS = ['kpiDefinitionVersion', 'kpiCycle', 'kpiResult'] as const;

export interface IndicatorDef {
  key: K.IndicatorKey;
  weight: number;
  params?: Record<string, number>;
}

/* ───────────── definitions ───────────── */

export async function currentDefinition(db: UserCtx['db'] | Tx) {
  return db.kpiDefinitionVersion.findFirst({ orderBy: { version: 'desc' } });
}

export async function listDefinitions(ctx: UserCtx) {
  assertCan(ctx.user, 'kpis', 'view');
  return ctx.db.kpiDefinitionVersion.findMany({ orderBy: { version: 'desc' }, take: 50 });
}

/** Head saves a new version (weights sum to 100). Closed cycles keep the version they were created with. */
export async function saveDefinition(
  ctx: UserCtx,
  input: { cycleType: KpiCycleType; indicators: IndicatorDef[] },
) {
  assertCan(ctx.user, 'kpis', 'update');
  if (ctx.user.role !== 'HEAD_INSTRUCTOR') throw new DomainError('forbidden', {}, 403); // nobody but Head edits (docs/09)
  if (!K.validateWeights(input.indicators)) throw new DomainError('weightsMustSum100');
  return ctx.tx(async (tx) => {
    const cur = await currentDefinition(tx);
    const v = await tx.kpiDefinitionVersion.create({
      data: {
        version: (cur?.version ?? 0) + 1,
        createdById: ctx.user.id,
        cycleType: input.cycleType,
        indicators: input.indicators as unknown as Prisma.InputJsonValue,
        activeFrom: new Date(),
      },
    });
    await audit(tx, {
      actor: ctx.user,
      module: 'kpis',
      action: 'kpi.definition',
      entityType: 'KpiDefinitionVersion',
      entityId: v.id,
      before: cur ? { version: cur.version, indicators: cur.indicators } : null,
      after: { version: v.version, indicators: input.indicators },
      meta: ctx.meta,
    });
    return { id: v.id, version: v.version };
  });
}

/* ───────────── cycles ───────────── */

export async function listCycles(ctx: UserCtx) {
  assertCan(ctx.user, 'kpis', 'view');
  const own = ctx.user.role === 'INSTRUCTOR';
  return ctx.db.kpiCycle.findMany({
    where: own ? { status: 'PUBLISHED' } : {},
    include: { definition: { select: { version: true } }, _count: { select: { results: true } } },
    orderBy: { startDate: 'desc' },
    take: 40,
  });
}

export async function createCycle(ctx: UserCtx, input: { name: string; startDate: Date; endDate: Date }) {
  assertCan(ctx.user, 'kpis', 'create');
  if (input.endDate <= input.startDate) throw new DomainError('validation');
  return ctx.tx(async (tx) => {
    const def = await currentDefinition(tx);
    if (!def) throw new DomainError('kpiNoDefinition', {}, 409);
    const c = await tx.kpiCycle.create({
      data: {
        definitionVersionId: def.id,
        name: input.name,
        startDate: input.startDate,
        endDate: input.endDate,
      },
    });
    await audit(tx, {
      actor: ctx.user,
      module: 'kpis',
      action: 'kpi.cycle.create',
      entityType: 'KpiCycle',
      entityId: c.id,
      after: { name: c.name, version: def.version },
      meta: ctx.meta,
    });
    return { id: c.id };
  });
}

/** Queue the calculation (tracked job). Re-running is allowed until published. */
export async function calculateCycle(ctx: UserCtx, cycleId: string) {
  assertCan(ctx.user, 'kpis', 'update');
  const c = await ctx.db.kpiCycle.findFirst({ where: { id: cycleId } });
  if (!c) throw new NotFoundError();
  if (c.status === 'PUBLISHED')
    throw new DomainError('invalidTransition', { from: c.status, to: 'CALCULATED' }, 409);
  const job = await startTrackedJob(ctx.academyId, 'kpi.calculate', ctx.user.id, { cycleId }, { cycleId });
  await audit(ctx.db, {
    actor: ctx.user,
    module: 'kpis',
    action: 'kpi.calculate',
    entityType: 'KpiCycle',
    entityId: cycleId,
    meta: ctx.meta,
  });
  return { jobId: job.id };
}

/** Gather raw data for one instructor × level inside the window and compute all indicators. */
export async function computeFor(
  tx: Tx,
  academyId: string,
  a: {
    instructorId: string;
    levelId: string;
    start: Date;
    end: Date;
    defs: IndicatorDef[];
    headReviewParts?: Parameters<typeof K.headReview>[0];
  },
) {
  const settings = await getSettings(tx as never, academyId);
  const win = { gte: a.start, lte: a.end };
  const groups = await tx.group.findMany({
    where: { levelId: a.levelId, instructorId: a.instructorId, sessions: { some: { startAt: win } } },
    include: { level: true },
    take: 100,
  });
  const gIds = groups.map((g) => g.id);
  const param = (k: K.IndicatorKey, p: string, d: number) =>
    a.defs.find((x) => x.key === k)?.params?.[p] ?? d;

  const [sessions, enrollments, entries, fps, submissions, contentItems, responses] = await Promise.all([
    tx.session.findMany({
      where: {
        groupId: { in: gIds },
        startAt: win,
        OR: [{ instructorId: a.instructorId }, { instructorId: null }],
      },
      select: { id: true, status: true, startAt: true, actualStartAt: true, cancelledByInstructor: true },
      take: 5000,
    }),
    tx.enrollment.findMany({
      where: { groupId: { in: gIds }, status: { in: ['ACTIVE', 'COMPLETED'] } },
      select: {
        id: true,
        groupId: true,
        studentId: true,
        attendance: { where: { session: { startAt: win } }, select: { status: true } },
      },
      take: 5000,
    }),
    tx.gradeEntry.findMany({
      where: { groupId: { in: gIds }, status: 'APPROVED' },
      select: { groupId: true, studentId: true, componentKey: true, scorePercent: true },
      take: 50000,
    }),
    tx.finalProjectSubmission.findMany({
      where: { groupId: { in: gIds } },
      select: {
        groupId: true,
        studentId: true,
        status: true,
        evaluations: { orderBy: { submittedAt: 'desc' }, take: 1, select: { passed: true } },
      },
      take: 5000,
    }),
    tx.submission.findMany({
      where: { assignment: { groupId: { in: gIds } }, gradedAt: win },
      select: { id: true, submittedAt: true, gradedAt: true, assignment: { select: { dueAt: true } } },
      take: 5000,
    }),
    tx.contentItem.findMany({
      where: { groupId: { in: gIds }, uploadedById: a.instructorId, submittedAt: win, copiedFromId: null },
      select: {
        id: true,
        status: true,
        rejectedOnce: true,
        submittedAt: true,
        groupId: true,
        sessionPlanId: true,
      },
      take: 5000,
    }),
    tx.surveyResponse.findMany({
      where: { round: { groupId: { in: gIds }, closesAt: win } },
      select: { id: true, answers: true },
      take: 5000,
    }),
  ]);

  // attendance: average of per-group rates
  const groupRates = groups.map((g) => {
    const marks = enrollments.filter((e) => e.groupId === g.id).flatMap((e) => e.attendance);
    return { groupId: g.id, rate: attendanceRate(marks, settings['attendance.excusedCountsAsPresent']) };
  });

  // results & final project: only groups that ended inside the window count as "level end"
  const ended = new Set(
    groups.filter((g) => g.endDate && g.endDate >= a.start && g.endDate <= a.end).map((g) => g.id),
  );
  const resultRows = enrollments
    .filter((e) => ended.has(e.groupId))
    .map((e) => {
      const g = groups.find((x) => x.id === e.groupId)!;
      const scheme = g.gradeSchemeSnapshot as unknown as SchemeComponent[];
      const byComp: Record<string, number[]> = {};
      for (const x of entries)
        if (x.groupId === e.groupId && x.studentId === e.studentId)
          (byComp[x.componentKey] ??= []).push(x.scorePercent);
      const rate = attendanceRate(e.attendance, settings['attendance.excusedCountsAsPresent']);
      const attKey = scheme.find((c) => c.type === 'ATTENDANCE')?.key;
      if (attKey && rate !== null) byComp[attKey] = [rate * 100];
      const fp = fps.find((f) => f.groupId === e.groupId && f.studentId === e.studentId);
      return {
        enrollmentId: e.id,
        finalPercent: Object.keys(byComp).length ? weightedTotal(scheme, byComp).total : null,
        passMark: g.level.minFinalGradePercent,
        approvedPassed: fp?.status === 'APPROVED' && Boolean(fp.evaluations[0]?.passed),
      };
    });

  // content: session start for the linked plan in the same group
  const planSessions = await tx.session.findMany({
    where: {
      groupId: { in: gIds },
      sessionPlanId: { in: contentItems.map((c) => c.sessionPlanId).filter((x): x is string => Boolean(x)) },
    },
    select: { groupId: true, sessionPlanId: true, startAt: true },
    take: 5000,
  });

  const scores: Partial<Record<K.IndicatorKey, K.IndicatorResult | null>> = {
    punctuality: K.punctuality(sessions, param('punctuality', 'graceMinutes', 10)),
    attendance: K.attendance(groupRates),
    results: K.results(resultRows),
    finalProject: K.finalProject(
      resultRows.map((r) => ({ enrollmentId: r.enrollmentId, approvedPassed: r.approvedPassed })),
    ),
    gradingTurnaround: K.gradingTurnaround(
      submissions.map((s) => ({
        id: s.id,
        startAt: new Date(Math.max(s.submittedAt.getTime(), s.assignment.dueAt.getTime())),
        gradedAt: s.gradedAt!,
      })),
      param('gradingTurnaround', 'targetHours', 72),
    ),
    feedback: K.feedback(
      responses
        .map((r) => {
          const ratings = Object.values(r.answers as Record<string, unknown>).filter(
            (v): v is number => typeof v === 'number' && v >= 1 && v <= 5,
          );
          return {
            id: r.id,
            avgRating: ratings.length ? ratings.reduce((s, x) => s + x, 0) / ratings.length : 0,
          };
        })
        .filter((r) => r.avgRating > 0),
      param('feedback', 'minResponses', 3),
    ),
    content: K.content(
      contentItems.map((c) => ({
        id: c.id,
        status: c.status,
        rejectedOnce: c.rejectedOnce,
        submittedAt: c.submittedAt!,
        sessionStartAt:
          planSessions.find((p) => p.groupId === c.groupId && p.sessionPlanId === c.sessionPlanId)?.startAt ??
          null,
      })),
    ),
    headReview: K.headReview(a.headReviewParts ?? null),
  };
  const weights = Object.fromEntries(a.defs.map((d) => [d.key, d.weight])) as Partial<
    Record<K.IndicatorKey, number>
  >;
  const indicatorScores = Object.fromEntries(
    K.INDICATORS.filter((k) => k in weights).map((k) => [
      k,
      scores[k] ? { ...scores[k], weight: weights[k] } : null,
    ]),
  );
  return { indicatorScores, total: K.kpiTotal(scores, weights), hasData: sessions.length > 0 };
}

/** Calculation job: every instructor × level with sessions in the window. Keeps manual reviews across re-runs. */
export async function runCalculation(
  academyId: string,
  cycleId: string,
  progress: (n: number) => Promise<void> = async () => {},
) {
  return tenantTx(academyId, (tx) => runCalculationTx(tx, academyId, cycleId, progress), {
    timeout: 300_000,
  });
}

export async function runCalculationTx(
  tx: Tx,
  academyId: string,
  cycleId: string,
  progress: (n: number) => Promise<void> = async () => {},
) {
  {
    {
      const c = await tx.kpiCycle.findFirstOrThrow({ where: { id: cycleId }, include: { definition: true } });
      if (c.status === 'PUBLISHED') return { results: 0 };
      const defs = c.definition.indicators as unknown as IndicatorDef[];
      const pairs = await tx.session.findMany({
        where: { startAt: { gte: c.startDate, lte: c.endDate }, group: { instructorId: { not: null } } },
        select: {
          group: { select: { instructorId: true, levelId: true, level: { select: { programId: true } } } },
        },
        distinct: ['groupId'],
        take: 5000,
      });
      const uniq = [
        ...new Map(pairs.map((p) => [`${p.group.instructorId}:${p.group.levelId}`, p.group])).values(),
      ];
      const existing = await tx.kpiResult.findMany({ where: { cycleId }, take: 5000 });
      const rows: {
        instructorId: string;
        levelId: string;
        programId: string;
        total: number | null;
        indicatorScores: unknown;
        manual: (typeof existing)[number] | undefined;
      }[] = [];
      for (const [i, p] of uniq.entries()) {
        const manual = existing.find((e) => e.instructorId === p.instructorId && e.levelId === p.levelId);
        const parts =
          (manual?.indicatorScores as { headReview?: { parts?: Parameters<typeof K.headReview>[0] } } | null)
            ?.headReview?.parts ?? null;
        const r = await computeFor(tx, academyId, {
          instructorId: p.instructorId!,
          levelId: p.levelId,
          start: c.startDate,
          end: c.endDate,
          defs,
          headReviewParts: parts,
        });
        if (r.indicatorScores.headReview && parts)
          (r.indicatorScores.headReview as Record<string, unknown>).parts = parts;
        rows.push({
          instructorId: p.instructorId!,
          levelId: p.levelId,
          programId: p.level.programId,
          total: r.total,
          indicatorScores: r.indicatorScores,
          manual,
        });
        if (i % 5 === 0) await progress((i / uniq.length) * 90);
      }
      // ranks within the peer group (same level)
      const byLevel = new Map<string, typeof rows>();
      for (const r of rows) byLevel.set(r.levelId, [...(byLevel.get(r.levelId) ?? []), r]);
      for (const peer of byLevel.values()) {
        for (const r of K.rankWithin(peer)) {
          const data = {
            programId: r.programId,
            indicatorScores: r.indicatorScores as Prisma.InputJsonValue,
            totalScore: r.total ?? 0,
            rankInPeer: r.rank,
            manualReviewScore: r.manual?.manualReviewScore ?? null,
            manualReviewNotes: r.manual?.manualReviewNotes ?? null,
          };
          if (r.manual) await tx.kpiResult.update({ where: { id: r.manual.id }, data });
          else
            await tx.kpiResult.create({
              data: { ...data, cycleId, instructorId: r.instructorId, levelId: r.levelId },
            });
        }
      }
      await tx.kpiCycle.update({
        where: { id: cycleId },
        data: { status: 'CALCULATED', calculatedAt: new Date() },
      });
      return { results: rows.length };
    }
  }
}

handlers['kpi.calculate'] = async (p) =>
  tracked(p.academyId, p.jobId as string | undefined, (progress) =>
    runCalculation(p.academyId, String(p.cycleId), progress),
  );

/** Head's structured observation (0–25 × 4) → recalculates that row's total. Audited. */
export async function saveHeadReview(
  ctx: UserCtx,
  input: {
    resultId: string;
    parts: { preparation: number; delivery: number; engagement: number; management: number };
    notes?: string;
  },
) {
  assertCan(ctx.user, 'kpis', 'update');
  return ctx.tx(async (tx) => {
    const r = await tx.kpiResult.findFirst({
      where: { AND: [scopeWhere(ctx.user, 'kpis', 'kpiResult'), { id: input.resultId }] },
      include: { cycle: { include: { definition: true } } },
    });
    if (!r) throw new NotFoundError();
    if (r.cycle.status === 'PUBLISHED')
      throw new DomainError('invalidTransition', { from: 'PUBLISHED', to: 'CALCULATED' }, 409);
    const defs = r.cycle.definition.indicators as unknown as IndicatorDef[];
    const hr = K.headReview(input.parts)!;
    const scores = { ...(r.indicatorScores as Record<string, K.IndicatorResult | null>) };
    if (defs.some((d) => d.key === 'headReview'))
      scores.headReview = {
        ...hr,
        weight: defs.find((d) => d.key === 'headReview')!.weight,
        parts: input.parts,
      } as never;
    const total = K.kpiTotal(scores as never, Object.fromEntries(defs.map((d) => [d.key, d.weight])));
    await tx.kpiResult.update({
      where: { id: r.id },
      data: {
        indicatorScores: scores as Prisma.InputJsonValue,
        manualReviewScore: hr.raw,
        manualReviewNotes: input.notes ?? null,
        totalScore: total ?? 0,
      },
    });
    // re-rank the peer group
    const peer = await tx.kpiResult.findMany({
      where: { cycleId: r.cycleId, levelId: r.levelId },
      take: 500,
    });
    for (const x of K.rankWithin(
      peer.map((p) => ({ id: p.id, total: p.id === r.id ? total : p.totalScore })),
    ))
      await tx.kpiResult.update({ where: { id: x.id }, data: { rankInPeer: x.rank } });
    await audit(tx, {
      actor: ctx.user,
      module: 'kpis',
      action: 'kpi.headReview',
      entityType: 'KpiResult',
      entityId: r.id,
      before: { manual: r.manualReviewScore, total: r.totalScore },
      after: { manual: hr.raw, total },
      meta: ctx.meta,
    });
  });
}

export async function publishCycle(ctx: UserCtx, cycleId: string) {
  assertCan(ctx.user, 'kpis', 'approve');
  return ctx.tx(async (tx) => {
    const c = await tx.kpiCycle.findFirst({ where: { id: cycleId } });
    if (!c) throw new NotFoundError();
    if (c.status !== 'CALCULATED')
      throw new DomainError('invalidTransition', { from: c.status, to: 'PUBLISHED' }, 409);
    const now = new Date();
    await tx.kpiCycle.update({ where: { id: c.id }, data: { status: 'PUBLISHED', publishedAt: now } });
    await tx.kpiResult.updateMany({ where: { cycleId: c.id }, data: { publishedAt: now } });
    await audit(tx, {
      actor: ctx.user,
      module: 'kpis',
      action: 'kpi.publish',
      entityType: 'KpiCycle',
      entityId: c.id,
      meta: ctx.meta,
    });
    const ins = await tx.kpiResult.findMany({
      where: { cycleId: c.id },
      select: { instructorId: true },
      distinct: ['instructorId'],
      take: 500,
    });
    for (const i of ins) await notify(tx, { userId: i.instructorId, type: 'kpi.published', title: c.name });
  });
}

/** Results of a cycle within scope (Head: supervised; Manager/Admin: all; Instructor: own published). */
export async function cycleResults(ctx: UserCtx, cycleId: string) {
  assertCan(ctx.user, 'kpis', 'view');
  const cycle = await ctx.db.kpiCycle.findFirst({ where: { id: cycleId }, include: { definition: true } });
  if (!cycle) throw new NotFoundError();
  const results = await ctx.db.kpiResult.findMany({
    where: { AND: [scopeWhere(ctx.user, 'kpis', 'kpiResult'), { cycleId }] },
    include: {
      instructor: { select: { id: true, instructorProfile: { select: { nameAr: true, nameEn: true } } } },
    },
    orderBy: [{ levelId: 'asc' }, { rankInPeer: 'asc' }],
    take: 1000,
  });
  const levels = await ctx.db.level.findMany({
    where: { id: { in: results.map((r) => r.levelId).filter((x): x is string => Boolean(x)) } },
    include: { program: { select: { code: true, nameAr: true, nameEn: true } } },
    take: 200,
  });
  return { cycle, results, levels };
}

/** Instructor "My KPIs": own published results across cycles (trend). */
export async function myKpis(ctx: UserCtx) {
  assertCan(ctx.user, 'kpis', 'view');
  const rows = await ctx.db.kpiResult.findMany({
    where: { AND: [scopeWhere(ctx.user, 'kpis', 'kpiResult'), { instructorId: ctx.user.id }] },
    include: { cycle: true },
    orderBy: { cycle: { startDate: 'asc' } },
    take: 200,
  });
  const levels = await ctx.db.level.findMany({
    where: { id: { in: rows.map((r) => r.levelId).filter((x): x is string => Boolean(x)) } },
    include: { program: { select: { code: true } } },
    take: 100,
  });
  return { rows, levels };
}
