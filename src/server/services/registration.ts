/**
 * M4 Registration & admissions + M5 placement/waiting list/transfer.
 * OWNS: Enrollment, WaitingListEntry, RegistrationRequest, PlacementTest.
 * The wizard (J-R1) is ONE transaction: student file → enrollment (or waiting list) → fee plan → first payment
 * → receipt. Idempotent per wizard session.
 */
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import type { UserCtx } from '../ctx';
import type { Tx } from '../db/prisma';
import { tenantDb } from '../db/prisma';
import { assertCan, ForbiddenError, NotFoundError } from '../auth/permissions';
import { scopeWhere } from '../auth/scope';
import { audit } from '../audit/audit';
import { DomainError } from '../core/errors';
import { withIdempotency } from '../core/idempotency';
import { assertTransition, REGISTRATION_REQUEST } from '../state/machines';
import { createUser } from './users';
import { createFeePlanTx, moveFeePlanTx, recordPaymentTx } from './payments';
import { notify } from './notifications';
import { hmac } from '../security/crypto';
import { limit } from '../security/rate-limit';
import { registrationStudentSchema } from '@/lib/validators/users';
import { CONSENT_VERSION } from '@/lib/privacy';

export const OWNS = ['enrollment', 'waitingListEntry', 'registrationRequest', 'placementTest'] as const;

/* ───────────── duplicate detection (M4) ───────────── */
export async function findDuplicates(ctx: UserCtx, q: { phone?: string; email?: string; nationalId?: string }) {
  assertCan(ctx.user, 'registration', 'create');
  const or: Prisma.UserWhereInput[] = [];
  if (q.phone) or.push({ phone: q.phone });
  if (q.email) or.push({ email: q.email.toLowerCase() });
  if (q.nationalId) or.push({ studentProfile: { nationalIdHash: hmac(q.nationalId, ctx.academyId) } });
  if (!or.length) return [];
  // duplicates are checked academy-wide (a student may live in another branch) but only minimal info is returned
  const rows = await ctx.db.user.findMany({ where: { academyId: ctx.academyId, role: 'STUDENT', OR: or }, include: { studentProfile: { select: { id: true, nameAr: true, nameEn: true, studentCode: true, homeBranchId: true } } }, take: 5 });
  return rows.map((u) => ({
    studentId: u.studentProfile?.id,
    studentCode: u.studentProfile?.studentCode,
    nameAr: u.studentProfile?.nameAr,
    nameEn: u.studentProfile?.nameEn,
    sameBranch: ctx.user.role !== 'RECEPTIONIST' || u.studentProfile?.homeBranchId === ctx.user.branchId,
    matches: { phone: !!q.phone && u.phone === q.phone, email: !!q.email && u.email === q.email.toLowerCase() },
  }));
}

/* ───────────── prerequisites (M4) ───────────── */
export async function prerequisiteStatus(db: Tx | UserCtx['db'], studentId: string | null, levelId: string) {
  const prereqs = await db.levelPrerequisite.findMany({ where: { levelId }, include: { requiredLevel: { select: { id: true, nameAr: true, nameEn: true, program: { select: { code: true } } } } } });
  if (!prereqs.length) return { ok: true, missing: [] as { levelId: string; label: string; placementAllowed: boolean }[] };
  const done = studentId ? await db.enrollment.findMany({ where: { studentId, status: 'COMPLETED', group: { levelId: { in: prereqs.map((p) => p.requiredLevelId) } } }, select: { group: { select: { levelId: true } } } }) : [];
  const passedPlacement = studentId ? await db.placementTest.count({ where: { studentId, levelId, passed: true } }) : 0;
  const doneIds = new Set(done.map((d) => d.group.levelId));
  const missing = prereqs.filter((p) => !doneIds.has(p.requiredLevelId)).map((p) => ({ levelId: p.requiredLevelId, label: `${p.requiredLevel.program.code} ${p.requiredLevel.nameEn}`, placementAllowed: p.allowPlacementTestBypass }));
  return { ok: missing.length === 0 || (passedPlacement > 0 && missing.every((m) => m.placementAllowed)), missing };
}

/* ───────────── open groups for placement ───────────── */
export async function placementGroups(ctx: UserCtx, levelId: string) {
  assertCan(ctx.user, 'groups', 'view');
  const groups = await ctx.db.group.findMany({
    where: { AND: [scopeWhere(ctx.user, 'groups', 'group'), { levelId, deletedAt: null, status: { in: ['OPEN', 'RUNNING', 'PLANNED'] } }] },
    include: {
      branch: { select: { nameAr: true, nameEn: true } },
      defaultRoom: { select: { name: true, nameEn: true, capacity: true } },
      instructor: { select: { instructorProfile: { select: { nameAr: true, nameEn: true } } } },
      _count: { select: { enrollments: { where: { status: 'ACTIVE' } }, waiting: { where: { status: 'WAITING' } } } },
    },
    orderBy: { startDate: 'asc' },
    take: 50,
  });
  return groups.map((g) => ({ ...g, seatsLeft: Math.max(0, g.capacity - g._count.enrollments) }));
}

/* ───────────── wizard (J-R1) ───────────── */
export const registrationSchema = z.object({
  idempotencyKey: z.string().min(8).max(80),
  locale: z.enum(['ar', 'en']).default('ar'),
  // 1. student — existing or new
  studentId: z.string().max(40).optional(),
  student: registrationStudentSchema.optional(),
  // 2. program & level
  levelId: z.string().max(40),
  prerequisiteOverride: z.object({ reason: z.string().trim().min(3).max(500) }).optional(),
  // 3. group or waiting list
  groupId: z.string().max(40).optional(),
  waitlist: z.boolean().default(false),
  attendanceMode: z.enum(['IN_PERSON', 'ONLINE']).default('IN_PERSON'),
  // 4. fees
  planType: z.enum(['FULL', 'INSTALLMENTS']).default('FULL'),
  installmentsCount: z.coerce.number().int().min(1).max(12).default(1),
  dueDates: z.array(z.coerce.date()).max(12).optional(),
  discountType: z.enum(['NONE', 'PERCENT', 'FIXED']).default('NONE'),
  discountValue: z.coerce.number().min(0).default(0), // percent or minor units
  discountReason: z.string().trim().max(500).optional(),
  firstPayment: z
    .object({ amount: z.coerce.number().int().positive(), method: z.enum(['CASH', 'BANK_TRANSFER', 'WALLET', 'CARD_POS', 'OTHER']), reference: z.string().trim().max(80).optional() })
    .optional(),
  requestId: z.string().max(40).optional(),
});
export type RegistrationInput = z.infer<typeof registrationSchema>;

export async function register(ctx: UserCtx, input: RegistrationInput, opts: { appUrl: string }) {
  assertCan(ctx.user, 'registration', 'create');
  if (!input.studentId && !input.student) throw new DomainError('validation');
  if (!input.waitlist && !input.groupId) throw new DomainError('validation');
  // Create the student file first (its own idempotent tx — the account + invite are valid even if the next
  // step needs a correction); everything else is one transaction.
  let studentProfileId = input.studentId;
  if (!studentProfileId && input.student) {
    // home branch: receptionist's own branch, else the chosen group's (physical) branch, else the given one
    let branchId = input.student.branchId;
    if (ctx.user.role === 'RECEPTIONIST') branchId = ctx.user.branchId ?? undefined;
    if (!branchId && input.groupId) {
      const g = await ctx.db.group.findFirst({ where: { AND: [scopeWhere(ctx.user, 'groups', 'group'), { id: input.groupId }] }, include: { branch: true } });
      if (g && !g.branch.isOnline) branchId = g.branchId;
    }
    if (!branchId) branchId = (await ctx.db.branch.findFirst({ where: { academyId: ctx.academyId, isActive: true, isOnline: false }, orderBy: { code: 'asc' } }))?.id;
    const created = await createUser(ctx, { ...input.student, branchId, role: 'STUDENT', idempotencyKey: `${input.idempotencyKey}-student` }, { appUrl: opts.appUrl, locale: input.locale, viaRegistration: true });
    studentProfileId = (await ctx.db.studentProfile.findFirstOrThrow({ where: { userId: created.id } })).id;
  }
  return ctx.tx((tx) =>
    withIdempotency(tx, input.idempotencyKey, 'registration.register', async () => {
      const student = await tx.studentProfile.findFirst({ where: { AND: [scopeWhere(ctx.user, 'users', 'student'), { id: studentProfileId }] } });
      if (!student) throw new NotFoundError();
      const level = await tx.level.findFirst({ where: { id: input.levelId, isActive: true } });
      if (!level) throw new NotFoundError();

      // prerequisites (M4)
      const pre = await prerequisiteStatus(tx, student.id, level.id);
      if (!pre.ok) {
        if (!input.prerequisiteOverride) throw new DomainError('prerequisiteMissing', { levels: pre.missing.map((m) => m.label).join(', ') }, 409);
        if (ctx.user.role !== 'MANAGER' && ctx.user.role !== 'ADMIN') throw new DomainError('prerequisiteOverrideManagerOnly', {}, 403);
        await audit(tx, { actor: ctx.user, module: 'registration', action: 'prerequisite.override', entityType: 'StudentProfile', entityId: student.id, after: { levelId: level.id, missing: pre.missing }, reason: input.prerequisiteOverride.reason, meta: ctx.meta });
      }

      if (input.waitlist) {
        const position = (await tx.waitingListEntry.count({ where: { levelId: level.id, groupId: input.groupId ?? null, status: 'WAITING' } })) + 1;
        const w = await tx.waitingListEntry.create({ data: { levelId: level.id, groupId: input.groupId ?? null, branchId: ctx.user.branchId ?? student.homeBranchId, studentId: student.id, position } });
        await audit(tx, { actor: ctx.user, module: 'registration', action: 'waitlist.add', entityType: 'WaitingListEntry', entityId: w.id, after: { position }, meta: ctx.meta });
        if (input.requestId) await markRequestEnrolled(tx, ctx, input.requestId, student.id);
        return { waitlisted: true as const, position, studentId: student.id };
      }

      // placement within capacity (M5 AC: #capacity+1 → blocked with "add to waiting list")
      const group = await tx.group.findFirst({ where: { AND: [scopeWhere(ctx.user, 'groups', 'group'), { id: input.groupId, levelId: level.id, deletedAt: null }] }, include: { defaultRoom: true } });
      if (!group) throw new NotFoundError();
      if (!['OPEN', 'RUNNING', 'PLANNED'].includes(group.status)) throw new DomainError('groupClosed', {}, 409);
      await tx.$queryRaw`SELECT id FROM "Group" WHERE id = ${group.id} FOR UPDATE`; // serialize seat counting
      const active = await tx.enrollment.count({ where: { groupId: group.id, status: 'ACTIVE' } });
      if (active >= group.capacity) throw new DomainError('groupFull', { capacity: group.capacity }, 409);
      const mode = group.deliveryMode === 'ONLINE' ? 'ONLINE' : group.deliveryMode === 'IN_PERSON' ? 'IN_PERSON' : input.attendanceMode;
      if (group.deliveryMode === 'HYBRID' && mode === 'IN_PERSON' && group.defaultRoom) {
        const inPerson = await tx.enrollment.count({ where: { groupId: group.id, status: 'ACTIVE', attendanceMode: 'IN_PERSON' } });
        if (inPerson >= group.defaultRoom.capacity) throw new DomainError('roomFull', { capacity: group.defaultRoom.capacity }, 409);
      }
      const existing = await tx.enrollment.findFirst({ where: { studentId: student.id, groupId: group.id } });
      if (existing) throw new DomainError('alreadyEnrolled', {}, 409);
      const enrollment = await tx.enrollment.create({ data: { studentId: student.id, groupId: group.id, attendanceMode: mode } });

      const firstDue = new Date(Math.max(Date.now(), group.startDate.getTime()));
      const { plan, needsApproval } = await createFeePlanTx(tx, ctx, {
        enrollmentId: enrollment.id,
        listPrice: level.price,
        discountType: input.discountType,
        discountValue: input.discountType === 'FIXED' ? Math.round(input.discountValue) : input.discountValue,
        discountReason: input.discountReason,
        planType: input.planType,
        installmentsCount: input.installmentsCount,
        firstDue: new Date(Date.UTC(firstDue.getUTCFullYear(), firstDue.getUTCMonth(), firstDue.getUTCDate())),
        dueDates: input.dueDates,
      });
      let receipt: { paymentId: string; receiptNumber: string; receiptId: string } | null = null;
      if (input.firstPayment) receipt = await recordPaymentTx(tx, ctx, { feePlanId: plan.id, ...input.firstPayment });
      await audit(tx, { actor: ctx.user, module: 'registration', action: 'enrollment.create', entityType: 'Enrollment', entityId: enrollment.id, after: { groupId: group.id, studentId: student.id, feePlanId: plan.id, net: plan.netAmount, discountPending: needsApproval }, meta: ctx.meta });
      if (input.requestId) await markRequestEnrolled(tx, ctx, input.requestId, student.id);
      await tx.waitingListEntry.updateMany({ where: { studentId: student.id, levelId: level.id, status: { in: ['WAITING', 'OFFERED'] } }, data: { status: 'PLACED' } });
      if (group.instructorId) await notify(tx, { userId: group.instructorId, type: 'enrollment.new', title: group.code });
      return { waitlisted: false as const, enrollmentId: enrollment.id, feePlanId: plan.id, groupCode: group.code, studentId: student.id, discountPending: needsApproval, receipt };
    }),
  );
}

/* ───────────── waiting list offers (M5) ───────────── */
/** When a seat frees: first WAITING entry becomes OFFERED and the branch receptionists are notified. */
export async function offerNextSeat(tx: Tx, groupId: string) {
  const g = await tx.group.findFirst({ where: { id: groupId } });
  if (!g) return null;
  const active = await tx.enrollment.count({ where: { groupId, status: 'ACTIVE' } });
  if (active >= g.capacity) return null;
  const next = await tx.waitingListEntry.findFirst({ where: { groupId, status: 'WAITING' }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] });
  if (!next) return null;
  await tx.waitingListEntry.update({ where: { id: next.id }, data: { status: 'OFFERED' } });
  const recs = await tx.user.findMany({ where: { role: 'RECEPTIONIST', branchId: g.branchId, isActive: true }, select: { id: true }, take: 20 });
  for (const r of recs) await notify(tx, { userId: r.id, type: 'waitlist.offered', title: g.code, data: { entryId: next.id } });
  return next.id;
}

/* ───────────── transfer & withdraw (M5) ───────────── */
export async function transferEnrollment(ctx: UserCtx, input: { enrollmentId: string; toGroupId: string; reason: string }) {
  assertCan(ctx.user, 'groups', 'assign');
  return ctx.tx(async (tx) => {
    const e = await tx.enrollment.findFirst({ where: { AND: [scopeWhere(ctx.user, 'groups', 'enrollment'), { id: input.enrollmentId, status: 'ACTIVE' }] }, include: { feePlan: true, group: true } });
    if (!e) throw new NotFoundError();
    const to = await tx.group.findFirst({ where: { AND: [scopeWhere(ctx.user, 'groups', 'group'), { id: input.toGroupId, levelId: e.group.levelId, status: { in: ['OPEN', 'RUNNING', 'PLANNED'] } }] } });
    if (!to) throw new NotFoundError();
    await tx.$queryRaw`SELECT id FROM "Group" WHERE id = ${to.id} FOR UPDATE`;
    if ((await tx.enrollment.count({ where: { groupId: to.id, status: 'ACTIVE' } })) >= to.capacity) throw new DomainError('groupFull', { capacity: to.capacity }, 409);
    // history (attendance/grades) stays on the old enrollment; the fee plan moves (M5)
    await tx.enrollment.update({ where: { id: e.id }, data: { status: 'TRANSFERRED', transferredToGroupId: to.id } });
    const ne = await tx.enrollment.create({ data: { studentId: e.studentId, groupId: to.id, attendanceMode: e.attendanceMode } });
    if (e.feePlan) await moveFeePlanTx(tx, e.feePlan.id, ne.id);
    await audit(tx, { actor: ctx.user, module: 'groups', action: 'enrollment.transfer', entityType: 'Enrollment', entityId: e.id, before: { groupId: e.groupId }, after: { groupId: to.id, newEnrollmentId: ne.id }, reason: input.reason, meta: ctx.meta });
    await offerNextSeat(tx, e.groupId);
    return { enrollmentId: ne.id };
  });
}

/* ───────────── registration requests (J-R2) ───────────── */
export const publicRequestSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().regex(/^(\+20|0020|0)?1[0125]\d{8}$/),
  email: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.email().max(200).optional()),
  programId: z.string().max(40),
  preferredBranchId: z.string().max(40),
  preferredMode: z.enum(['IN_PERSON', 'ONLINE', 'HYBRID']).optional(),
  preferredTime: z.string().trim().max(80).optional(),
  website: z.string().max(0).optional(), // honeypot — must stay empty (M4 AC)
  consent: z.preprocess((v) => v === 'on' || v === 'true' || v === true, z.literal(true)), // PDPL notice accepted
});

/** Public, unauthenticated (rate limited per IP + honeypot). Returns nothing that reveals data. */
export async function submitPublicRequest(academyId: string, raw: unknown, meta: { ip?: string | null }) {
  const p = publicRequestSchema.safeParse(raw);
  if (!p.success) return { ok: false as const, error: p.error.issues.some((i) => i.path[0] === 'consent') ? 'consentRequired' : 'validation' };
  if ((await limit(academyId, 'publicForm', meta.ip ?? 'na')).limited) return { ok: false as const, error: 'rateLimited' };
  const db = tenantDb(academyId);
  const [prog, branch] = await Promise.all([
    db.program.findFirst({ where: { academyId, id: p.data.programId, isActive: true } }),
    db.branch.findFirst({ where: { academyId, id: p.data.preferredBranchId, isActive: true } }),
  ]);
  if (!prog || !branch) return { ok: false as const, error: 'validation' };
  const phone = p.data.phone.replace(/^\+20|^0020/, '0').replace(/^(?!0)/, '0');
  const r = await db.registrationRequest.create({
    data: { source: 'PUBLIC_FORM', name: p.data.name, phone, email: p.data.email?.toLowerCase() ?? null, programId: prog.id, preferredBranchId: branch.id, preferredMode: p.data.preferredMode ?? null, preferredTime: p.data.preferredTime ?? null, consentAt: new Date(), consentVersion: CONSENT_VERSION },
  });
  const recs = await db.user.findMany({ where: { academyId, role: 'RECEPTIONIST', branchId: branch.id, isActive: true }, select: { id: true }, take: 20 });
  for (const u of recs) await db.notification.create({ data: { userId: u.id, type: 'request.new', title: p.data.name, link: null, data: { requestId: r.id } } });
  return { ok: true as const };
}

export async function listRequests(ctx: UserCtx, f: { status?: string; q?: string; take?: number }) {
  assertCan(ctx.user, 'registration', 'view');
  return ctx.db.registrationRequest.findMany({
    where: { AND: [scopeWhere(ctx.user, 'registration', 'registrationRequest'), f.status ? { status: f.status as never } : {}, f.q ? { OR: [{ name: { contains: f.q } }, { phone: { contains: f.q } }] } : {}] },
    include: { program: { select: { code: true, nameAr: true, nameEn: true } }, preferredBranch: { select: { nameAr: true, nameEn: true } } },
    orderBy: { createdAt: 'desc' },
    take: Math.min(f.take ?? 100, 200),
  });
}

export async function updateRequest(ctx: UserCtx, input: { id: string; status?: 'CONTACTED' | 'PLACEMENT_SCHEDULED' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED'; note?: string; placementAt?: Date }) {
  assertCan(ctx.user, 'registration', 'update');
  return ctx.tx(async (tx) => {
    const r = await tx.registrationRequest.findFirst({ where: { AND: [scopeWhere(ctx.user, 'registration', 'registrationRequest'), { id: input.id }] } });
    if (!r) throw new NotFoundError();
    const data: Prisma.RegistrationRequestUpdateInput = { assignedToId: ctx.user.id };
    if (input.status && input.status !== r.status) {
      assertTransition(REGISTRATION_REQUEST, r.status, input.status);
      data.status = input.status;
    }
    if (input.note) data.notes = [...((r.notes as unknown[]) ?? []), { at: new Date().toISOString(), by: ctx.user.id, text: input.note.slice(0, 1000) }] as Prisma.InputJsonValue;
    await tx.registrationRequest.update({ where: { id: r.id }, data });
    if (input.status === 'PLACEMENT_SCHEDULED' && input.placementAt && r.levelId) {
      await tx.placementTest.create({ data: { requestId: r.id, levelId: r.levelId, scheduledAt: input.placementAt } });
    }
    await audit(tx, { actor: ctx.user, module: 'registration', action: 'request.update', entityType: 'RegistrationRequest', entityId: r.id, before: { status: r.status }, after: { status: input.status ?? r.status }, meta: ctx.meta });
  });
}

async function markRequestEnrolled(tx: Tx, ctx: UserCtx, requestId: string, studentId: string) {
  const r = await tx.registrationRequest.findFirst({ where: { AND: [scopeWhere(ctx.user, 'registration', 'registrationRequest'), { id: requestId }] } });
  if (!r) throw new NotFoundError();
  if (r.status !== 'ACCEPTED') {
    // walk the state machine: NEW/CONTACTED/PLACEMENT_SCHEDULED → ACCEPTED → ENROLLED
    assertTransition(REGISTRATION_REQUEST, r.status, 'ACCEPTED');
  }
  await tx.registrationRequest.update({ where: { id: r.id }, data: { status: 'ENROLLED', studentId } });
}

/** Placement test result (M4): pass allows bypassing a prerequisite that permits it. */
export async function recordPlacement(ctx: UserCtx, input: { studentId: string; levelId: string; score: number; passed: boolean; notes?: string }) {
  assertCan(ctx.user, 'registration', 'update');
  const st = await ctx.db.studentProfile.findFirst({ where: { AND: [scopeWhere(ctx.user, 'users', 'student'), { id: input.studentId }] } });
  if (!st) throw new NotFoundError();
  if (ctx.user.role === 'STUDENT') throw new ForbiddenError();
  return ctx.tx(async (tx) => {
    const t = await tx.placementTest.create({ data: { studentId: st.id, levelId: input.levelId, scheduledAt: new Date(), score: input.score, passed: input.passed, notes: input.notes } });
    await audit(tx, { actor: ctx.user, module: 'registration', action: 'placement.record', entityType: 'PlacementTest', entityId: t.id, after: input, meta: ctx.meta });
    return t;
  });
}
