/**
 * M5 Groups (batches) + session generation. OWNS: Group, Session (creation), RoomBooking (session bookings).
 */
import type { Prisma } from '@prisma/client';
import type { UserCtx } from '../ctx';
import type { Tx } from '../db/prisma';
import { assertCan, ForbiddenError, NotFoundError } from '../auth/permissions';
import { scopeWhere } from '../auth/scope';
import { audit } from '../audit/audit';
import { DomainError } from '../core/errors';
import { withIdempotency } from '../core/idempotency';
import { afterCursor, decodeCursor, toPage } from '../core/pagination';
import { getSettings } from '../settings';
import { generateSessions } from '../schedule/generate';
import { detectConflicts, hasBlocking, type Conflict, type Slot } from '../schedule/conflicts';
import { loadExistingSlots, travelFn } from '../schedule/load';
import { assertTransition, GROUP } from '../state/machines';
import { notify } from './notifications';
import type { GroupDraft } from '@/lib/validators/groups';

export const OWNS = ['group', 'session', 'roomBooking'] as const;

export async function listGroups(ctx: UserCtx, f: { branchId?: string; status?: string; levelId?: string; q?: string; cursor?: string; take?: number }) {
  assertCan(ctx.user, 'groups', 'view');
  const take = Math.min(f.take ?? 25, 100);
  const rows = await ctx.db.group.findMany({
    where: {
      AND: [
        scopeWhere(ctx.user, 'groups', 'group'),
        { deletedAt: null },
        f.branchId ? { branchId: f.branchId } : {},
        f.status ? { status: f.status as never } : {},
        f.levelId ? { levelId: f.levelId } : {},
        f.q ? { code: { contains: f.q.toUpperCase() } } : {},
        afterCursor(decodeCursor(f.cursor)),
      ],
    },
    include: {
      level: { select: { order: true, nameAr: true, nameEn: true, program: { select: { code: true, nameAr: true, nameEn: true } } } },
      branch: { select: { code: true, nameAr: true, nameEn: true } },
      instructor: { select: { id: true, instructorProfile: { select: { nameAr: true, nameEn: true } } } },
      _count: { select: { enrollments: { where: { status: 'ACTIVE' } }, waiting: { where: { status: 'WAITING' } } } },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: take + 1,
  });
  return toPage(rows, take);
}

export async function getGroup(ctx: UserCtx, id: string) {
  assertCan(ctx.user, 'groups', 'view');
  const g = await ctx.db.group.findFirst({
    where: { AND: [scopeWhere(ctx.user, 'groups', 'group'), { id, deletedAt: null }] },
    include: {
      level: { include: { program: true } },
      branch: true,
      defaultRoom: true,
      instructor: { select: { id: true, instructorProfile: { select: { nameAr: true, nameEn: true } } } },
      sessions: { orderBy: { startAt: 'asc' }, take: 300, include: { room: { select: { name: true, nameEn: true } }, sessionPlan: { select: { titleAr: true, titleEn: true } } } },
      _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } },
    },
  });
  if (!g) throw new NotFoundError();
  return g;
}

async function nextGroupCode(tx: Tx, programCode: string, levelOrder: number, branchCode: string) {
  const prefix = `G-${programCode}${levelOrder}-${branchCode}-`;
  const last = await tx.group.findFirst({ where: { code: { startsWith: prefix } }, orderBy: { code: 'desc' }, select: { code: true } });
  const n = last ? Number(last.code.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(n).padStart(2, '0')}`;
}

/** Instructor eligibility for assignment by this actor (D4): head may only assign supervised instructors. */
async function assertAssignable(ctx: UserCtx, db: Tx | UserCtx['db'], instructorId: string) {
  const inst = await db.user.findFirst({ where: { id: instructorId, role: 'INSTRUCTOR', isActive: true, deletedAt: null }, include: { instructorProfile: { include: { branches: true } } } });
  if (!inst) throw new NotFoundError();
  if (ctx.user.role === 'HEAD_INSTRUCTOR' && !ctx.user.supervisesAll) {
    const sup = inst.instructorProfile?.supervisorId;
    if (sup && sup !== ctx.user.id) throw new DomainError('instructorNotSupervised', {}, 403);
  }
  return inst;
}

interface Plan {
  generated: ReturnType<typeof generateSessions>;
  conflicts: Conflict[];
  level: Prisma.LevelGetPayload<{ include: { program: true; sessionPlans: true } }>;
  branch: { id: string; code: string; isOnline: boolean };
  room: { id: string; capacity: number; branchId: string } | null;
}

async function planGroup(ctx: UserCtx, db: Tx | UserCtx['db'], draft: GroupDraft): Promise<Plan> {
  const settings = await getSettings(db);
  const level = await db.level.findFirst({ where: { id: draft.levelId, isActive: true }, include: { program: true, sessionPlans: { orderBy: { order: 'asc' } } } });
  if (!level) throw new NotFoundError();
  const branch = await db.branch.findFirst({ where: { academyId: ctx.academyId, id: draft.branchId, isActive: true } });
  if (!branch) throw new NotFoundError();
  const room = draft.defaultRoomId ? await db.room.findFirst({ where: { id: draft.defaultRoomId, branchId: branch.id, isActive: true, deletedAt: null } }) : null;
  if (draft.defaultRoomId && !room) throw new NotFoundError();
  if (draft.instructorId) await assertAssignable(ctx, db, draft.instructorId);

  const generated = generateSessions({
    startDate: draft.startDate,
    pattern: draft.pattern,
    count: level.sessionsCount,
    holidays: settings.holidays,
    tz: settings['academy.timezone'],
  });
  if (!generated.length) throw new DomainError('validation');
  const candidates: Slot[] = generated.map((s) => ({
    id: `new-${s.index}`,
    startAt: s.startAt,
    endAt: s.endAt,
    instructorId: draft.instructorId ?? null,
    roomId: draft.deliveryMode === 'ONLINE' ? null : (room?.id ?? null),
    branchId: branch.id,
    mode: draft.deliveryMode,
  }));
  const existing = await loadExistingSlots(db, ctx.academyId, {
    instructorIds: draft.instructorId ? [draft.instructorId] : [],
    roomIds: room ? [room.id] : [],
    from: generated[0].startAt,
    to: generated[generated.length - 1].endAt,
  });
  const conflicts = detectConflicts({
    candidates,
    existing,
    travelMinutes: await travelFn(db, ctx.academyId),
    roomCapacity: room ? new Map([[room.id, room.capacity]]) : undefined,
    // In-person groups: every seat sits in the room. Hybrid splits seats; checked at placement (M5).
    inPersonCount: draft.deliveryMode === 'IN_PERSON' ? draft.capacity : undefined,
  });
  return { generated, conflicts, level, branch, room };
}

/** Wizard preview: generated sessions + conflicts, nothing written. */
export async function previewGroup(ctx: UserCtx, draft: GroupDraft) {
  assertCan(ctx.user, 'groups', 'create');
  const p = await planGroup(ctx, ctx.db, draft);
  const plans = p.level.sessionPlans;
  return {
    sessions: p.generated.map((s, i) => ({ ...s, startAt: s.startAt.toISOString(), endAt: s.endAt.toISOString(), titleAr: plans[i]?.titleAr ?? null, titleEn: plans[i]?.titleEn ?? null })),
    conflicts: p.conflicts.map((c) => ({ type: c.type, severity: c.severity, index: Number(c.slotId.replace('new-', '')), params: c.params })),
    endDate: p.generated[p.generated.length - 1].date,
  };
}

export async function createGroup(ctx: UserCtx, draft: GroupDraft) {
  assertCan(ctx.user, 'groups', 'create');
  return ctx.tx((tx) =>
    withIdempotency(tx, draft.idempotencyKey, 'groups.create', async () => {
      const p = await planGroup(ctx, tx, draft);
      if (hasBlocking(p.conflicts)) throw new DomainError('scheduleConflicts', { count: p.conflicts.filter((c) => c.severity === 'BLOCK').length }, 409);
      const code = await nextGroupCode(tx, p.level.program.code, p.level.order, p.branch.code);
      const last = p.generated[p.generated.length - 1];
      const group = await tx.group.create({
        data: {
          code,
          levelId: p.level.id,
          branchId: p.branch.id,
          deliveryMode: draft.deliveryMode,
          capacity: draft.capacity,
          instructorId: draft.instructorId ?? null,
          defaultRoomId: p.room?.id ?? null,
          defaultMeetingUrl: draft.defaultMeetingUrl ?? null,
          startDate: new Date(`${draft.startDate}T00:00:00Z`),
          endDate: new Date(`${last.date}T00:00:00Z`),
          schedulePattern: draft.pattern as Prisma.InputJsonValue,
          status: draft.status,
          gradeSchemeSnapshot: p.level.gradeScheme as Prisma.InputJsonValue,
        },
      });
      for (const [i, s] of p.generated.entries()) {
        const session = await tx.session.create({
          data: {
            groupId: group.id,
            sessionPlanId: p.level.sessionPlans[i]?.id ?? null,
            index: s.index,
            date: new Date(`${s.date}T00:00:00Z`),
            startAt: s.startAt,
            endAt: s.endAt,
            roomId: draft.deliveryMode === 'ONLINE' ? null : (p.room?.id ?? null),
            meetingUrl: draft.deliveryMode === 'IN_PERSON' ? null : (draft.defaultMeetingUrl ?? null),
            instructorId: draft.instructorId ?? null,
          },
        });
        if (session.roomId) await tx.roomBooking.create({ data: { roomId: session.roomId, startAt: s.startAt, endAt: s.endAt, purpose: 'SESSION', sessionId: session.id, bookedById: ctx.user.id } });
      }
      await audit(tx, { actor: ctx.user, module: 'groups', action: 'group.create', entityType: 'Group', entityId: group.id, after: { code, ...draft, sessions: p.generated.length }, meta: ctx.meta });
      if (draft.instructorId) await notify(tx, { userId: draft.instructorId, type: 'group.assigned', title: code });
      return { id: group.id, code, sessions: p.generated.length, warnings: p.conflicts.length };
    }),
  );
}

/** Assign / change instructor (J-H2): conflict-checked across branches incl. travel, audited, notified. */
export async function assignInstructor(ctx: UserCtx, input: { groupId: string; instructorId: string; reason: string }) {
  assertCan(ctx.user, 'groups', 'assign');
  if (ctx.user.role === 'RECEPTIONIST') throw new ForbiddenError(); // receptionist "assign" = place students, not instructors
  return ctx.tx(async (tx) => {
    const g = await tx.group.findFirst({ where: { AND: [scopeWhere(ctx.user, 'groups', 'group'), { id: input.groupId, deletedAt: null }] }, include: { branch: true } });
    if (!g) throw new NotFoundError();
    await assertAssignable(ctx, tx, input.instructorId);
    const future = await tx.session.findMany({ where: { groupId: g.id, startAt: { gt: new Date() }, status: { in: ['SCHEDULED', 'MAKEUP'] } }, orderBy: { startAt: 'asc' }, take: 300 });
    if (future.length) {
      const existing = await loadExistingSlots(tx, ctx.academyId, { instructorIds: [input.instructorId], roomIds: [], from: future[0].startAt, to: future[future.length - 1].endAt, excludeGroupId: g.id });
      const conflicts = detectConflicts({
        candidates: future.map((s) => ({ id: s.id, groupId: g.id, startAt: s.startAt, endAt: s.endAt, instructorId: input.instructorId, branchId: g.branchId, mode: g.deliveryMode })),
        existing,
        travelMinutes: await travelFn(tx, ctx.academyId),
      });
      if (hasBlocking(conflicts)) throw new DomainError('scheduleConflicts', { count: conflicts.length }, 409);
    }
    const before = { instructorId: g.instructorId };
    await tx.group.update({ where: { id: g.id }, data: { instructorId: input.instructorId } });
    await tx.session.updateMany({ where: { groupId: g.id, startAt: { gt: new Date() }, status: { in: ['SCHEDULED', 'MAKEUP'] } }, data: { instructorId: input.instructorId } });
    await audit(tx, { actor: ctx.user, module: 'groups', action: 'group.assign_instructor', entityType: 'Group', entityId: g.id, before, after: { instructorId: input.instructorId }, reason: input.reason, meta: ctx.meta });
    await notify(tx, { userId: input.instructorId, type: 'group.assigned', title: g.code });
    const students = await tx.enrollment.findMany({ where: { groupId: g.id, status: 'ACTIVE' }, select: { student: { select: { userId: true } } }, take: 500 });
    for (const s of students) await notify(tx, { userId: s.student.userId, type: 'group.instructor_changed', title: g.code });
    return { futureSessions: future.length };
  });
}

export async function transitionGroup(ctx: UserCtx, input: { groupId: string; to: 'OPEN' | 'RUNNING' | 'COMPLETED' | 'CANCELLED'; reason?: string }) {
  assertCan(ctx.user, 'groups', 'update');
  return ctx.tx(async (tx) => {
    const g = await tx.group.findFirst({ where: { AND: [scopeWhere(ctx.user, 'groups', 'group'), { id: input.groupId }] } });
    if (!g) throw new NotFoundError();
    assertTransition(GROUP, g.status, input.to);
    if (input.to === 'CANCELLED' && !input.reason) throw new DomainError('reasonRequired');
    await tx.group.update({ where: { id: g.id }, data: { status: input.to, version: { increment: 1 } } });
    if (input.to === 'CANCELLED') {
      const cancelled = await tx.session.findMany({ where: { groupId: g.id, startAt: { gt: new Date() }, status: { in: ['SCHEDULED', 'MAKEUP'] } }, select: { id: true }, take: 500 });
      await tx.session.updateMany({ where: { id: { in: cancelled.map((s) => s.id) } }, data: { status: 'CANCELLED', cancelReason: input.reason } });
      await tx.roomBooking.deleteMany({ where: { sessionId: { in: cancelled.map((s) => s.id) } } });
    }
    await audit(tx, { actor: ctx.user, module: 'groups', action: 'group.status', entityType: 'Group', entityId: g.id, before: { status: g.status }, after: { status: input.to }, reason: input.reason, meta: ctx.meta });
  });
}

/** Options for the wizard. */
export async function groupWizardOptions(ctx: UserCtx, locale: string) {
  assertCan(ctx.user, 'groups', 'create');
  const ar = locale === 'ar';
  const [levels, branches, rooms, instructors] = await Promise.all([
    ctx.db.level.findMany({ where: { academyId: ctx.academyId, isActive: true, program: { isActive: true, deletedAt: null } }, include: { program: true }, orderBy: [{ program: { code: 'asc' } }, { order: 'asc' }], take: 500 }),
    ctx.db.branch.findMany({ where: { academyId: ctx.academyId, isActive: true }, orderBy: { code: 'asc' }, take: 200 }),
    ctx.db.room.findMany({ where: { academyId: ctx.academyId, isActive: true, deletedAt: null }, orderBy: { name: 'asc' }, take: 1000 }),
    ctx.db.user.findMany({ where: { academyId: ctx.academyId, role: 'INSTRUCTOR', isActive: true, deletedAt: null }, include: { instructorProfile: { include: { branches: true } } }, take: 500 }),
  ]);
  return {
    levels: levels.map((l) => ({ id: l.id, label: `${l.program.code}${l.order} · ${ar ? l.program.nameAr : l.program.nameEn} — ${ar ? l.nameAr : l.nameEn}`, capacity: l.defaultCapacity, sessions: l.sessionsCount })),
    branches: branches.map((b) => ({ id: b.id, label: ar ? b.nameAr : b.nameEn, isOnline: b.isOnline })),
    rooms: rooms.map((r) => ({ id: r.id, branchId: r.branchId, label: `${ar ? r.name : (r.nameEn ?? r.name)} (${r.capacity})`, capacity: r.capacity })),
    instructors: instructors.map((u) => ({ id: u.id, label: (ar ? u.instructorProfile?.nameAr : u.instructorProfile?.nameEn) ?? u.email ?? u.id, branchIds: u.instructorProfile?.branches.map((b) => b.branchId) ?? [] })),
  };
}

/** First attendance save marks the session HELD and stamps actualStartAt (punctuality KPI). Caller's tx. */
export async function markSessionHeldTx(tx: Tx, sessionId: string, actualStartAt: Date) {
  await tx.session.updateMany({ where: { id: sessionId, status: { in: ['SCHEDULED', 'MAKEUP'] } }, data: { status: 'HELD', actualStartAt } });
}

/* ───── session-level writers used by schedule.ts (this module owns Session & RoomBooking) ───── */
export async function setSessionLinksTx(tx: Tx, sessionId: string, links: { meetingUrl?: string | null; recordingUrl?: string | null }) {
  await tx.session.update({ where: { id: sessionId }, data: { ...(links.meetingUrl !== undefined ? { meetingUrl: links.meetingUrl } : {}), ...(links.recordingUrl !== undefined ? { recordingUrl: links.recordingUrl } : {}) } });
}

export async function cancelSessionTx(tx: Tx, sessionId: string, reason: string, byInstructor: boolean) {
  await tx.session.update({ where: { id: sessionId }, data: { status: 'CANCELLED', cancelReason: reason, cancelledByInstructor: byInstructor } });
  await tx.roomBooking.deleteMany({ where: { sessionId } });
}

export async function createMakeupTx(
  tx: Tx,
  i: { of: { id: string; groupId: string; index: number; sessionPlanId: string | null; meetingUrl: string | null; date: Date }; startAt: Date; endAt: Date; roomId: string | null; instructorId: string | null; bookedById: string },
) {
  const s = await tx.session.create({
    data: { groupId: i.of.groupId, sessionPlanId: i.of.sessionPlanId, index: i.of.index, date: new Date(`${i.startAt.toISOString().slice(0, 10)}T00:00:00Z`), startAt: i.startAt, endAt: i.endAt, roomId: i.roomId, meetingUrl: i.of.meetingUrl, status: 'MAKEUP', makeupOfSessionId: i.of.id, instructorId: i.instructorId },
  });
  if (i.roomId) await tx.roomBooking.create({ data: { roomId: i.roomId, startAt: i.startAt, endAt: i.endAt, purpose: 'MAKEUP', sessionId: s.id, bookedById: i.bookedById } });
  return s;
}

export async function bookRoomTx(tx: Tx, i: { roomId: string; startAt: Date; endAt: Date; purpose: 'EVENT' | 'OTHER' | 'MAKEUP'; title: string; bookedById: string }) {
  return tx.roomBooking.create({ data: { roomId: i.roomId, startAt: i.startAt, endAt: i.endAt, purpose: i.purpose, title: i.title.slice(0, 120), bookedById: i.bookedById } });
}
