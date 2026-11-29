/**
 * M3 Programs & courses. OWNS: Program, Level, SessionPlan, LevelPrerequisite, Rubric, RubricCriterion,
 * FinalProjectBrief. Field-level split (DECISIONS D35): HEAD edits academic fields only.
 */
import type { Prisma } from '@prisma/client';
import type { z } from 'zod';
import type { UserCtx } from '../ctx';
import { assertCan, NotFoundError } from '../auth/permissions';
import { scopeWhere } from '../auth/scope';
import { audit, diff } from '../audit/audit';
import { DomainError } from '../core/errors';
import { LEVEL_COMMERCIAL, type briefSchema, type levelSchema, type prerequisitesSchema, type programSchema, type sessionPlansSchema } from '@/lib/validators/programs';

export const OWNS = ['program', 'level', 'sessionPlan', 'levelPrerequisite', 'rubric', 'rubricCriterion', 'finalProjectBrief'] as const;

const isCommercialEditor = (ctx: UserCtx) => ctx.user.role === 'ADMIN' || ctx.user.role === 'MANAGER';

export async function listPrograms(ctx: UserCtx) {
  assertCan(ctx.user, 'programs', 'view');
  return ctx.db.program.findMany({
    where: { AND: [scopeWhere(ctx.user, 'programs', 'program'), { deletedAt: null }] },
    include: { levels: { orderBy: { order: 'asc' }, select: { id: true, order: true, nameAr: true, nameEn: true, price: true, isActive: true, sessionsCount: true, _count: { select: { groups: true } } } } },
    orderBy: { code: 'asc' },
    take: 200,
  });
}

export async function getProgram(ctx: UserCtx, id: string) {
  assertCan(ctx.user, 'programs', 'view');
  const p = await ctx.db.program.findFirst({
    where: { AND: [scopeWhere(ctx.user, 'programs', 'program'), { id, deletedAt: null }] },
    include: {
      levels: {
        orderBy: { order: 'asc' },
        include: {
          sessionPlans: { orderBy: { order: 'asc' }, take: 200 },
          prerequisites: true,
          briefs: { include: { rubric: { include: { criteria: { orderBy: { order: 'asc' } } } } } },
          _count: { select: { groups: true } },
        },
      },
    },
  });
  if (!p) throw new NotFoundError();
  return p;
}

export async function saveProgram(ctx: UserCtx, input: z.infer<typeof programSchema>) {
  assertCan(ctx.user, 'programs', input.id ? 'update' : 'create');
  if (!isCommercialEditor(ctx)) throw new DomainError('commercialFieldsOnly', {}, 403);
  return ctx.tx(async (tx) => {
    const data = { code: input.code, slug: input.slug, nameAr: input.nameAr, nameEn: input.nameEn, descriptionAr: input.descriptionAr ?? null, descriptionEn: input.descriptionEn ?? null, category: input.category ?? null, isActive: input.isActive };
    if (!input.id) {
      const p = await tx.program.create({ data });
      await audit(tx, { actor: ctx.user, module: 'programs', action: 'program.create', entityType: 'Program', entityId: p.id, after: data, meta: ctx.meta });
      return { id: p.id };
    }
    const cur = await tx.program.findFirst({ where: { id: input.id, deletedAt: null } });
    if (!cur) throw new NotFoundError();
    await tx.program.update({ where: { id: cur.id }, data });
    const d = diff(cur as unknown as Record<string, unknown>, data);
    if (d.changed) await audit(tx, { actor: ctx.user, module: 'programs', action: 'program.update', entityType: 'Program', entityId: cur.id, before: d.before, after: d.after, meta: ctx.meta });
    return { id: cur.id };
  });
}

const DEFAULT_SCHEME = [
  { key: 'assignments', nameAr: 'التكليفات', nameEn: 'Assignments', type: 'ASSIGNMENTS', weight: 30 },
  { key: 'exams', nameAr: 'الاختبارات', nameEn: 'Exams', type: 'EXAMS', weight: 20 },
  { key: 'finalProject', nameAr: 'المشروع النهائي', nameEn: 'Final project', type: 'FINAL_PROJECT', weight: 40 },
  { key: 'attendance', nameAr: 'الحضور', nameEn: 'Attendance', type: 'ATTENDANCE', weight: 10 },
];

export async function saveLevel(ctx: UserCtx, input: z.infer<typeof levelSchema>) {
  assertCan(ctx.user, 'programs', 'update');
  const touchesCommercial = LEVEL_COMMERCIAL.some((k) => input[k] !== undefined);
  if (touchesCommercial && !isCommercialEditor(ctx)) throw new DomainError('commercialFieldsOnly', {}, 403);
  if (!input.id && !isCommercialEditor(ctx)) throw new DomainError('commercialFieldsOnly', {}, 403);
  return ctx.tx(async (tx) => {
    const prog = await tx.program.findFirst({ where: { id: input.programId, deletedAt: null } });
    if (!prog) throw new NotFoundError();
    const { id: _id, programId: _p, ...fields } = input;
    const data = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as Prisma.LevelUncheckedUpdateInput;
    if (!input.id) {
      const order = ((await tx.level.aggregate({ where: { programId: prog.id }, _max: { order: true } }))._max.order ?? 0) + 1;
      const lvl = await tx.level.create({
        data: {
          programId: prog.id,
          order,
          nameAr: input.nameAr ?? `المستوى ${order}`,
          nameEn: input.nameEn ?? `Level ${order}`,
          durationWeeks: input.durationWeeks ?? 6,
          sessionsCount: input.sessionsCount ?? 12,
          defaultCapacity: input.defaultCapacity ?? 18,
          price: input.price ?? 0,
          gradeScheme: (input.gradeScheme ?? DEFAULT_SCHEME) as Prisma.InputJsonValue,
          minAttendancePercent: input.minAttendancePercent ?? 75,
          minFinalGradePercent: input.minFinalGradePercent ?? 60,
          requiresFinalProject: input.requiresFinalProject ?? true,
        },
      });
      await audit(tx, { actor: ctx.user, module: 'programs', action: 'level.create', entityType: 'Level', entityId: lvl.id, after: lvl, meta: ctx.meta });
      return { id: lvl.id };
    }
    const cur = await tx.level.findFirst({ where: { id: input.id, programId: prog.id } });
    if (!cur) throw new NotFoundError();
    await tx.level.update({ where: { id: cur.id }, data });
    const d = diff(cur as unknown as Record<string, unknown>, data as Record<string, unknown>);
    if (d.changed) await audit(tx, { actor: ctx.user, module: 'programs', action: 'level.update', entityType: 'Level', entityId: cur.id, before: d.before, after: d.after, meta: ctx.meta });
    return { id: cur.id };
  });
}

/** M3 AC: cannot delete a level that has groups (deactivate instead). */
export async function deleteLevel(ctx: UserCtx, id: string) {
  assertCan(ctx.user, 'programs', 'delete');
  return ctx.tx(async (tx) => {
    const lvl = await tx.level.findFirst({ where: { id }, include: { _count: { select: { groups: true } } } });
    if (!lvl) throw new NotFoundError();
    if (lvl._count.groups > 0) throw new DomainError('levelHasGroups', {}, 409);
    await tx.levelPrerequisite.deleteMany({ where: { OR: [{ levelId: id }, { requiredLevelId: id }] } });
    await tx.sessionPlan.deleteMany({ where: { levelId: id } });
    await tx.finalProjectBrief.deleteMany({ where: { levelId: id } });
    await tx.level.delete({ where: { id } });
    await audit(tx, { actor: ctx.user, module: 'programs', action: 'level.delete', entityType: 'Level', entityId: id, before: lvl, meta: ctx.meta });
  });
}

/** Replace session plans of a level (academic). Existing plans keep their ids (sessions link to them). */
export async function saveSessionPlans(ctx: UserCtx, input: z.infer<typeof sessionPlansSchema>) {
  assertCan(ctx.user, 'programs', 'update');
  return ctx.tx(async (tx) => {
    const lvl = await tx.level.findFirst({ where: { id: input.levelId }, include: { sessionPlans: true } });
    if (!lvl) throw new NotFoundError();
    const keep = new Set(input.plans.map((p) => p.id).filter(Boolean));
    const removable = lvl.sessionPlans.filter((p) => !keep.has(p.id));
    if (removable.length) {
      const used = await tx.session.count({ where: { sessionPlanId: { in: removable.map((p) => p.id) } } });
      if (used) throw new DomainError('levelHasGroups', {}, 409);
      await tx.sessionPlan.deleteMany({ where: { id: { in: removable.map((p) => p.id) } } });
    }
    // two-phase reorder to avoid (levelId, order) unique clashes
    await tx.sessionPlan.updateMany({ where: { levelId: lvl.id }, data: { order: { increment: 10000 } } });
    for (const [i, p] of input.plans.entries()) {
      const data = { titleAr: p.titleAr, titleEn: p.titleEn, objectives: p.objectives ?? null, durationMinutes: p.durationMinutes, order: i + 1 };
      if (p.id && lvl.sessionPlans.some((x) => x.id === p.id)) await tx.sessionPlan.update({ where: { id: p.id }, data });
      else await tx.sessionPlan.create({ data: { ...data, levelId: lvl.id } });
    }
    await tx.level.update({ where: { id: lvl.id }, data: { sessionsCount: input.plans.length } });
    await audit(tx, { actor: ctx.user, module: 'programs', action: 'sessionPlans.save', entityType: 'Level', entityId: lvl.id, before: { count: lvl.sessionPlans.length }, after: { count: input.plans.length }, meta: ctx.meta });
  });
}

export async function savePrerequisites(ctx: UserCtx, input: z.infer<typeof prerequisitesSchema>) {
  assertCan(ctx.user, 'programs', 'update');
  return ctx.tx(async (tx) => {
    const lvl = await tx.level.findFirst({ where: { id: input.levelId } });
    if (!lvl) throw new NotFoundError();
    const ids = input.items.map((i) => i.requiredLevelId);
    if (ids.includes(lvl.id)) throw new DomainError('validation');
    if (ids.length && (await tx.level.count({ where: { id: { in: ids } } })) !== ids.length) throw new NotFoundError();
    const before = await tx.levelPrerequisite.findMany({ where: { levelId: lvl.id } });
    await tx.levelPrerequisite.deleteMany({ where: { levelId: lvl.id } });
    for (const i of input.items) await tx.levelPrerequisite.create({ data: { levelId: lvl.id, requiredLevelId: i.requiredLevelId, allowPlacementTestBypass: i.allowPlacementTestBypass } });
    await audit(tx, { actor: ctx.user, module: 'programs', action: 'prerequisites.save', entityType: 'Level', entityId: lvl.id, before, after: input.items, meta: ctx.meta });
  });
}

export async function saveBrief(ctx: UserCtx, input: z.infer<typeof briefSchema>) {
  assertCan(ctx.user, 'programs', 'update');
  return ctx.tx(async (tx) => {
    const lvl = await tx.level.findFirst({ where: { id: input.levelId }, include: { briefs: true } });
    if (!lvl) throw new NotFoundError();
    const existing = lvl.briefs[0];
    // New rubric version every save (old evaluations keep pointing at their rubric).
    const rubric = await tx.rubric.create({
      data: {
        name: input.rubric.name,
        passPercent: input.rubric.passPercent ?? null,
        criteria: { create: input.rubric.criteria.map((c, i) => ({ nameAr: c.nameAr, nameEn: c.nameEn, description: c.description ?? null, maxScore: c.maxScore, weight: c.weight, order: i + 1 })) },
      },
    });
    const data = { titleAr: input.titleAr, titleEn: input.titleEn, description: input.description, deadlineOffsetDays: input.deadlineOffsetDays, rubricId: rubric.id };
    const brief = existing ? await tx.finalProjectBrief.update({ where: { id: existing.id }, data }) : await tx.finalProjectBrief.create({ data: { ...data, levelId: lvl.id } });
    await audit(tx, { actor: ctx.user, module: 'programs', action: 'brief.save', entityType: 'FinalProjectBrief', entityId: brief.id, before: existing ?? null, after: { ...data, criteria: input.rubric.criteria }, meta: ctx.meta });
    return { id: brief.id };
  });
}
