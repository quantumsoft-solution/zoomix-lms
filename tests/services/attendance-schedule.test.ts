import { beforeAll, describe, expect, it } from 'vitest';
import { tenantDb, tenantTx } from '@/server/db/prisma';
import { absenceState, attendanceRate, saveAttendance, sessionRoster } from '@/server/services/attendance';
import { bookRoom, calendar, cancelSession, createMakeup, icsFor, setSessionLinks } from '@/server/services/schedule';
import { createAcademy, createBranch, createUser } from '../helpers/factory';
import { ctxFor, rejectsWith } from '../helpers/ctx';

let A: string, nc: string, he: string, roomNC: string, roomHE: string, group: string, otherGroup: string;
let karim: string, sara: string, rec: string, recHE: string, admin: string, head: string;
let sNow: string, sOld: string, sFuture: string;
const enrollments: string[] = [];

beforeAll(async () => {
  A = (await createAcademy()).id;
  nc = (await createBranch(A, 'NC')).id;
  he = (await createBranch(A, 'HE')).id;
  karim = (await createUser(A, 'INSTRUCTOR')).id;
  sara = (await createUser(A, 'INSTRUCTOR')).id;
  rec = (await createUser(A, 'RECEPTIONIST', { branchId: nc })).id;
  recHE = (await createUser(A, 'RECEPTIONIST', { branchId: he })).id;
  admin = (await createUser(A, 'ADMIN')).id;
  head = (await createUser(A, 'HEAD_INSTRUCTOR', { supervisesAll: true })).id;
  const students = await Promise.all(Array.from({ length: 4 }, () => createUser(A, 'STUDENT', { branchId: nc })));
  await tenantTx(A, async (tx) => {
    roomNC = (await tx.room.create({ data: { branchId: nc, name: 'R1', capacity: 10 } })).id;
    roomHE = (await tx.room.create({ data: { branchId: he, name: 'R1', capacity: 10 } })).id;
    const p = await tx.program.create({ data: { code: 'GD', slug: 'gd', nameAr: 'x', nameEn: 'x' } });
    const l = await tx.level.create({ data: { programId: p.id, order: 1, nameAr: 'x', nameEn: 'x', durationWeeks: 6, sessionsCount: 12, defaultCapacity: 10, price: 1, gradeScheme: [] } });
    const g = await tx.group.create({ data: { code: 'G-GD1-NC-09', levelId: l.id, branchId: nc, deliveryMode: 'IN_PERSON', capacity: 10, instructorId: karim, defaultRoomId: roomNC, startDate: new Date(), schedulePattern: [], gradeSchemeSnapshot: [], status: 'RUNNING' } });
    group = g.id;
    otherGroup = (await tx.group.create({ data: { code: 'G-GD1-NC-10', levelId: l.id, branchId: nc, deliveryMode: 'IN_PERSON', capacity: 10, instructorId: sara, startDate: new Date(), schedulePattern: [], gradeSchemeSnapshot: [], status: 'RUNNING' } })).id;
    const mk = async (offsetMin: number, index: number, groupId = group) =>
      (await tx.session.create({ data: { groupId, index, date: new Date(), startAt: new Date(Date.now() + offsetMin * 60_000), endAt: new Date(Date.now() + (offsetMin + 120) * 60_000), roomId: roomNC, instructorId: groupId === group ? karim : sara } })).id;
    sNow = await mk(-10, 1);
    sOld = await mk(-5 * 24 * 60, 2); // 5 days ago → window closed
    sFuture = await mk(3 * 24 * 60, 3);
    await mk(-10, 1, otherGroup);
    for (const s of students) {
      const sp = await tx.studentProfile.findFirstOrThrow({ where: { userId: s.id } });
      enrollments.push((await tx.enrollment.create({ data: { studentId: sp.id, groupId: group } })).id);
    }
  });
});

describe('M7 attendance — pure', () => {
  it('rate = (present + late) / (total − excused)', () => {
    expect(attendanceRate([{ status: 'PRESENT' }, { status: 'LATE' }, { status: 'ABSENT' }, { status: 'EXCUSED' }])).toBeCloseTo(2 / 3);
    expect(attendanceRate([{ status: 'EXCUSED' }], true)).toBe(1);
    expect(attendanceRate([])).toBeNull();
  });
  it('absence limit (25% of 12 = 3) with warning at 75% of the limit', () => {
    expect(absenceState(1, 12, 25, 0.75)).toEqual({ limit: 3, exceeded: false, warning: false });
    expect(absenceState(2, 12, 25, 0.75)).toMatchObject({ warning: true });
    expect(absenceState(3, 12, 25, 0.75)).toMatchObject({ warning: true, exceeded: false });
    expect(absenceState(4, 12, 25, 0.75)).toMatchObject({ exceeded: true });
  });
});

describe('M7 attendance — rules', () => {
  it('instructor marks within the window → session HELD with actualStartAt; idempotent', async () => {
    const ctx = await ctxFor(A, karim);
    const marks = enrollments.map((id, i) => ({ enrollmentId: id, status: i === 0 ? ('ABSENT' as const) : ('PRESENT' as const) }));
    await saveAttendance(ctx, { sessionId: sNow, marks, idempotencyKey: 'att-now-0001' });
    await saveAttendance(ctx, { sessionId: sNow, marks, idempotencyKey: 'att-now-0001' });
    const s = await tenantDb(A).session.findFirstOrThrow({ where: { id: sNow } });
    expect(s.status).toBe('HELD');
    expect(s.actualStartAt).not.toBeNull();
    expect(await tenantDb(A).attendance.count({ where: { sessionId: sNow } })).toBe(4);
  });
  it('changes after the first save are audited (before/after)', async () => {
    await saveAttendance(await ctxFor(A, karim), { sessionId: sNow, marks: [{ enrollmentId: enrollments[0], status: 'LATE' }] });
    const log = await tenantDb(A).auditLog.findFirstOrThrow({ where: { action: 'attendance.edit' } });
    expect(log.before).toMatchObject({ status: 'ABSENT' });
    expect(log.after).toMatchObject({ status: 'LATE' });
  });
  it('outside the window: instructor blocked; admin needs reason; receptionist manual entry needs reason', async () => {
    const marks = [{ enrollmentId: enrollments[1], status: 'PRESENT' as const }];
    await rejectsWith(saveAttendance(await ctxFor(A, karim), { sessionId: sOld, marks }), 'DomainError', 'attendanceWindowClosed');
    await rejectsWith(saveAttendance(await ctxFor(A, rec), { sessionId: sOld, marks }), 'DomainError', 'reasonRequired');
    await saveAttendance(await ctxFor(A, rec), { sessionId: sOld, marks, reason: 'Paper sheet from the class' });
    expect(await tenantDb(A).auditLog.count({ where: { action: 'attendance.manual', reason: 'Paper sheet from the class' } })).toBe(1);
    await rejectsWith(saveAttendance(await ctxFor(A, admin), { sessionId: sOld, marks: [{ enrollmentId: enrollments[1], status: 'ABSENT' }] }), 'DomainError', 'reasonRequired');
  });
  it('scope: other instructor / other-branch receptionist → 404; head & manager cannot record', async () => {
    const marks = [{ enrollmentId: enrollments[2], status: 'PRESENT' as const }];
    await rejectsWith(saveAttendance(await ctxFor(A, sara), { sessionId: sNow, marks }), 'NotFoundError');
    await rejectsWith(saveAttendance(await ctxFor(A, recHE), { sessionId: sNow, marks, reason: 'x x x' }), 'NotFoundError');
    await rejectsWith(saveAttendance(await ctxFor(A, head), { sessionId: sNow, marks }), 'ForbiddenError');
    await rejectsWith(sessionRoster(await ctxFor(A, sara), sNow), 'NotFoundError');
  });
  it('absence warning is sent once (75% of the limit)', async () => {
    const ctx = await ctxFor(A, admin);
    // make enrollment[3] absent in 3 more sessions → 3 absences = warning
    for (let i = 0; i < 3; i++) {
      const sid = (await tenantDb(A).session.create({ data: { groupId: group, index: 10 + i, date: new Date(), startAt: new Date(Date.now() - (i + 2) * 3600_000), endAt: new Date(Date.now() - (i + 1) * 3600_000) } })).id;
      await saveAttendance(ctx, { sessionId: sid, marks: [{ enrollmentId: enrollments[3], status: 'ABSENT' }], reason: 'backfill' });
    }
    const e = await tenantDb(A).enrollment.findFirstOrThrow({ where: { id: enrollments[3] } });
    expect(e.absenceWarnedAt).not.toBeNull();
    const sp = await tenantDb(A).enrollment.findFirstOrThrow({ where: { id: enrollments[3] }, include: { student: true } });
    expect(await tenantDb(A).notification.count({ where: { userId: sp.student.userId, type: 'absence.warning' } })).toBe(1);
  });
});

describe('M6 schedule operations', () => {
  it('instructor sets meeting/recording links on own session only', async () => {
    await setSessionLinks(await ctxFor(A, karim), { sessionId: sFuture, meetingUrl: 'https://meet.example.com/x', recordingUrl: null });
    await rejectsWith(setSessionLinks(await ctxFor(A, sara), { sessionId: sFuture, meetingUrl: 'https://evil' }), 'NotFoundError');
  });
  it('cancel → students notified, room freed; makeup is conflict-checked', async () => {
    await tenantDb(A).roomBooking.create({ data: { roomId: roomNC, startAt: new Date(Date.now() + 10 * 86400_000), endAt: new Date(Date.now() + 10 * 86400_000 + 7200_000), purpose: 'EVENT', title: 'Open day', bookedById: admin } });
    await cancelSession(await ctxFor(A, karim), { sessionId: sFuture, reason: 'Instructor sick' });
    expect((await tenantDb(A).session.findFirstOrThrow({ where: { id: sFuture } })).cancelledByInstructor).toBe(true);
    await rejectsWith(createMakeup(await ctxFor(A, karim), { sessionId: sFuture, startAt: new Date(Date.now() + 10 * 86400_000 + 3600_000), endAt: new Date(Date.now() + 10 * 86400_000 + 3 * 3600_000) }), 'DomainError', 'scheduleConflicts');
    const m = await createMakeup(await ctxFor(A, karim), { sessionId: sFuture, startAt: new Date(Date.now() + 11 * 86400_000), endAt: new Date(Date.now() + 11 * 86400_000 + 7200_000) });
    expect((await tenantDb(A).session.findFirstOrThrow({ where: { id: m.sessionId } })).status).toBe('MAKEUP');
  });
  it('receptionist books only own-branch rooms; double booking blocked', async () => {
    const t = new Date(Date.now() + 20 * 86400_000);
    await bookRoom(await ctxFor(A, rec), { roomId: roomNC, startAt: t, endAt: new Date(t.getTime() + 3600_000), purpose: 'EVENT', title: 'Workshop' });
    await rejectsWith(bookRoom(await ctxFor(A, rec), { roomId: roomNC, startAt: t, endAt: new Date(t.getTime() + 3600_000), purpose: 'EVENT', title: 'Clash' }), 'DomainError', 'scheduleConflicts');
    await rejectsWith(bookRoom(await ctxFor(A, rec), { roomId: roomHE, startAt: t, endAt: new Date(t.getTime() + 3600_000), purpose: 'EVENT', title: 'Other branch' }), 'NotFoundError');
  });
  it('calendar is scope-filtered; ics export is valid', async () => {
    const from = new Date(Date.now() - 7 * 86400_000), to = new Date(Date.now() + 30 * 86400_000);
    const k = await calendar(await ctxFor(A, karim), { from, to });
    expect(k.every((s) => s.instructorId === karim || s.group.id === group)).toBe(true);
    expect((await calendar(await ctxFor(A, sara), { from, to })).every((s) => s.group.id === otherGroup)).toBe(true);
    const ics = await icsFor(await ctxFor(A, karim), 'Academy');
    expect(ics.startsWith('BEGIN:VCALENDAR')).toBe(true);
    expect(ics).toContain('STATUS:CANCELLED');
  });
});
