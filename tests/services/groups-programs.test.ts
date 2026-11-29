import { beforeAll, describe, expect, it } from 'vitest';
import { tenantDb, tenantTx } from '@/server/db/prisma';
import { assignInstructor, createGroup, getGroup, listGroups, previewGroup, transitionGroup } from '@/server/services/groups';
import { deleteLevel, saveLevel } from '@/server/services/programs';
import { groupDraftSchema } from '@/lib/validators/groups';
import { levelSchema } from '@/lib/validators/programs';
import { createAcademy, createBranch, createUser as mkUser } from '../helpers/factory';
import { ctxFor, rejectsWith } from '../helpers/ctx';

let A: string, B: string;
let nc: string, he: string, room2: string, smallRoom: string, levelId: string;
let manager: string, head: string, karim: string, omar: string, headSupervised: string, receptionist: string, instructorB: string;
const SCHEME = [
  { key: 'assignments', nameAr: 'ت', nameEn: 'A', type: 'ASSIGNMENTS', weight: 30 },
  { key: 'exams', nameAr: 'ا', nameEn: 'E', type: 'EXAMS', weight: 20 },
  { key: 'finalProject', nameAr: 'م', nameEn: 'F', type: 'FINAL_PROJECT', weight: 40 },
  { key: 'attendance', nameAr: 'ح', nameEn: 'T', type: 'ATTENDANCE', weight: 10 },
];

beforeAll(async () => {
  A = (await createAcademy()).id;
  B = (await createAcademy()).id;
  nc = (await createBranch(A, 'NC')).id;
  he = (await createBranch(A, 'HE')).id;
  await createBranch(B, 'NC');
  await tenantTx(A, async (tx) => {
    room2 = (await tx.room.create({ data: { branchId: nc, name: 'Room 2', capacity: 16 } })).id;
    smallRoom = (await tx.room.create({ data: { branchId: he, name: 'Tiny', capacity: 4 } })).id;
    await tx.branchTravel.createMany({ data: [{ fromBranchId: nc, toBranchId: he, minutes: 40 }, { fromBranchId: he, toBranchId: nc, minutes: 40 }] });
    const p = await tx.program.create({ data: { code: 'GD', slug: 'gd', nameAr: 'تصميم', nameEn: 'Design' } });
    const l = await tx.level.create({ data: { programId: p.id, order: 1, nameAr: 'م1', nameEn: 'L1', durationWeeks: 6, sessionsCount: 12, defaultCapacity: 16, price: 450000, gradeScheme: SCHEME } });
    levelId = l.id;
    await tx.sessionPlan.createMany({ data: Array.from({ length: 12 }, (_, i) => ({ levelId: l.id, order: i + 1, titleAr: `م${i + 1}`, titleEn: `S${i + 1}` })) });
  });
  manager = (await mkUser(A, 'MANAGER')).id;
  head = (await mkUser(A, 'HEAD_INSTRUCTOR')).id; // supervises only own instructors
  headSupervised = (await mkUser(A, 'INSTRUCTOR')).id;
  await tenantDb(A).instructorProfile.update({ where: { userId: headSupervised }, data: { supervisorId: head } });
  karim = (await mkUser(A, 'INSTRUCTOR')).id;
  omar = (await mkUser(A, 'INSTRUCTOR')).id;
  const otherHead = (await mkUser(A, 'HEAD_INSTRUCTOR')).id;
  await tenantDb(A).instructorProfile.update({ where: { userId: omar }, data: { supervisorId: otherHead } });
  receptionist = (await mkUser(A, 'RECEPTIONIST', { branchId: nc })).id;
  instructorB = (await mkUser(B, 'INSTRUCTOR')).id;
});

const draft = (o: Record<string, unknown> = {}) =>
  groupDraftSchema.parse({
    levelId, branchId: nc, deliveryMode: 'IN_PERSON', capacity: 16, defaultRoomId: room2, instructorId: karim,
    startDate: '2027-01-03', pattern: [{ weekday: 0, startTime: '18:00', endTime: '20:00' }, { weekday: 2, startTime: '18:00', endTime: '20:00' }], ...o,
  });

describe('M5 groups', () => {
  let groupId: string;
  it('preview shows 12 sessions and no conflicts; create writes group + sessions + bookings + audit', async () => {
    const ctx = await ctxFor(A, manager);
    const pv = await previewGroup(ctx, draft());
    expect(pv.sessions).toHaveLength(12);
    expect(pv.conflicts).toEqual([]);
    const g = await createGroup(ctx, draft({ idempotencyKey: 'grp-create-0001' }));
    groupId = g.id;
    expect(g.code).toBe('G-GD1-NC-01');
    expect(await tenantDb(A).session.count({ where: { groupId } })).toBe(12);
    expect(await tenantDb(A).roomBooking.count({ where: { session: { groupId } } })).toBe(12);
    expect((await tenantDb(A).session.findFirstOrThrow({ where: { groupId, index: 1 } })).sessionPlanId).toBeTruthy();
    expect(await tenantDb(A).auditLog.count({ where: { entityId: groupId, action: 'group.create' } })).toBe(1);
    // idempotent re-submit
    expect((await createGroup(ctx, draft({ idempotencyKey: 'grp-create-0001' }))).id).toBe(groupId);
    expect(await tenantDb(A).group.count({ where: { levelId } })).toBe(1);
  });

  it('same room / same instructor at same time → blocked with scheduleConflicts', async () => {
    const ctx = await ctxFor(A, manager);
    await rejectsWith(createGroup(ctx, draft({ instructorId: omar })), 'DomainError', 'scheduleConflicts'); // room double booking
    const pv = await previewGroup(ctx, draft({ instructorId: omar }));
    expect(new Set(pv.conflicts.map((c) => c.type))).toEqual(new Set(['ROOM_DOUBLE_BOOKING']));
  });

  it('travel buffer: karim in HE 20:20 right after NC 18–20 → INSTRUCTOR_TRAVEL', async () => {
    const pv = await previewGroup(await ctxFor(A, manager), draft({ branchId: he, defaultRoomId: undefined, deliveryMode: 'ONLINE', capacity: 10, pattern: [{ weekday: 0, startTime: '20:20', endTime: '22:00' }] }));
    expect(pv.conflicts).toEqual([]); // online → no travel
    await rejectsWith(
      createGroup(await ctxFor(A, manager), groupDraftSchema.parse({ levelId, branchId: he, deliveryMode: 'HYBRID', capacity: 4, defaultRoomId: smallRoom, instructorId: karim, startDate: '2027-01-03', pattern: [{ weekday: 0, startTime: '20:20', endTime: '22:00' }] })),
      'DomainError',
      'scheduleConflicts',
    );
  });

  it('room capacity: in-person capacity 16 in a 4-seat room → ROOM_CAPACITY', async () => {
    const pv = await previewGroup(await ctxFor(A, manager), draft({ branchId: he, defaultRoomId: smallRoom, instructorId: undefined, startDate: '2027-03-01' }));
    expect(pv.conflicts.some((c) => c.type === 'ROOM_CAPACITY')).toBe(true);
  });

  it('head assigns only supervised instructors; receptionist cannot assign instructors', async () => {
    const h = await ctxFor(A, head);
    await rejectsWith(assignInstructor(h, { groupId, instructorId: omar, reason: 'swap' }), 'DomainError', 'instructorNotSupervised');
    await assignInstructor(h, { groupId, instructorId: headSupervised, reason: 'Karim on leave' });
    expect((await tenantDb(A).group.findFirstOrThrow({ where: { id: groupId } })).instructorId).toBe(headSupervised);
    expect(await tenantDb(A).session.count({ where: { groupId, instructorId: headSupervised } })).toBe(12);
    expect(await tenantDb(A).auditLog.count({ where: { entityId: groupId, action: 'group.assign_instructor', reason: 'Karim on leave' } })).toBe(1);
    await rejectsWith(assignInstructor(await ctxFor(A, receptionist), { groupId, instructorId: karim, reason: 'x x x' }), 'ForbiddenError');
  });

  it('cross-tenant / scope: B cannot see A group; instructor sees only own groups', async () => {
    await rejectsWith(getGroup(await ctxFor(B, instructorB), groupId), 'NotFoundError');
    expect((await listGroups(await ctxFor(A, karim), {})).items).toEqual([]);
    expect((await listGroups(await ctxFor(A, headSupervised), {})).items.map((g) => g.id)).toEqual([groupId]);
    await rejectsWith(assignInstructor(await ctxFor(A, manager), { groupId, instructorId: instructorB, reason: 'foreign' }), 'NotFoundError');
  });

  it('status transitions follow the state machine; cancel needs reason & frees rooms', async () => {
    const ctx = await ctxFor(A, manager);
    await rejectsWith(transitionGroup(ctx, { groupId, to: 'COMPLETED' }), 'DomainError', 'invalidTransition');
    await rejectsWith(transitionGroup(ctx, { groupId, to: 'CANCELLED' }), 'DomainError', 'reasonRequired');
    await transitionGroup(ctx, { groupId, to: 'CANCELLED', reason: 'Not enough students' });
    expect(await tenantDb(A).roomBooking.count({ where: { session: { groupId } } })).toBe(0);
  });
});

describe('M3 programs — field split & rules', () => {
  it('head cannot change commercial fields; can change academic', async () => {
    const h = await ctxFor(A, head);
    await rejectsWith(saveLevel(h, levelSchema.parse({ id: levelId, programId: (await tenantDb(A).level.findFirstOrThrow({ where: { id: levelId } })).programId, price: 1 })), 'DomainError', 'commercialFieldsOnly');
    const lvl = await tenantDb(A).level.findFirstOrThrow({ where: { id: levelId } });
    await saveLevel(h, levelSchema.parse({ id: levelId, programId: lvl.programId, minAttendancePercent: 80 }));
    expect((await tenantDb(A).level.findFirstOrThrow({ where: { id: levelId } })).minAttendancePercent).toBe(80);
  });
  it('grade scheme weights must total 100 (M3 AC)', () => {
    const bad = levelSchema.safeParse({ programId: 'x', gradeScheme: [{ ...SCHEME[0], weight: 50 }, { ...SCHEME[1], weight: 40 }] });
    expect(bad.success).toBe(false);
    expect(JSON.stringify(bad.error)).toContain('weightsMustSum100');
  });
  it('cannot delete a level that has groups', async () => {
    await rejectsWith(deleteLevel(await ctxFor(A, manager), levelId), 'DomainError', 'levelHasGroups');
  });
});

describe('form blanks (regression: "assign later" sent instructorId="")', () => {
  it('empty strings become undefined before validation', async () => {
    const d = groupDraftSchema.parse({ levelId, branchId: nc, deliveryMode: 'ONLINE', capacity: 10, instructorId: '', defaultRoomId: '', defaultMeetingUrl: '', startDate: '2027-06-06', pattern: [{ weekday: 0, startTime: '07:00', endTime: '08:00' }] });
    expect(d.instructorId).toBeUndefined();
    expect(d.defaultRoomId).toBeUndefined();
    const g = await createGroup(await ctxFor(A, manager), d);
    expect((await tenantDb(A).group.findFirstOrThrow({ where: { id: g.id } })).instructorId).toBeNull();
  });
});
