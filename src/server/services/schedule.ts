/**
 * M6 Schedules, rooms & online sessions (session-level operations). Session/RoomBooking writes are delegated
 * to their owner (groups.ts) — this module only reads, checks conflicts and calls those writers.
 */
import type { UserCtx } from '../ctx';
import { assertCan, ForbiddenError, NotFoundError } from '../auth/permissions';
import { scopeWhere } from '../auth/scope';
import { audit } from '../audit/audit';
import { DomainError } from '../core/errors';
import { detectConflicts, hasBlocking } from '../schedule/conflicts';
import { loadExistingSlots, travelFn } from '../schedule/load';
import { assertTransition, SESSION } from '../state/machines';
import { notify } from './notifications';
import { bookRoomTx, cancelSessionTx, createMakeupTx, setSessionLinksTx } from './groups';

type CalendarFilter = { from: Date; to: Date; groupId?: string; roomId?: string; branchId?: string; instructorId?: string };

function calendarWhere(ctx: UserCtx, f: CalendarFilter) {
  assertCan(ctx.user, 'schedule', 'view');
  if (f.to.getTime() - f.from.getTime() > 62 * 86400_000) throw new DomainError('validation'); // bounded window
  return {
    AND: [
      scopeWhere(ctx.user, 'schedule', 'session'),
      { startAt: { lt: f.to }, endAt: { gt: f.from } },
      f.groupId ? { groupId: f.groupId } : {},
      f.roomId ? { roomId: f.roomId } : {},
      f.branchId ? { group: { branchId: f.branchId } } : {},
      f.instructorId ? { instructorId: f.instructorId } : {},
    ],
  };
}

/** Light pass (ids + times) so large week views fetch details only for the rows they render (Phase 5). */
export async function calendarIndex(ctx: UserCtx, f: CalendarFilter) {
  return ctx.db.session.findMany({ where: calendarWhere(ctx, f), select: { id: true, startAt: true }, orderBy: { startAt: 'asc' }, take: 2000 });
}

export async function calendar(ctx: UserCtx, f: CalendarFilter & { ids?: string[] }) {
  return ctx.db.session.findMany({
    where: f.ids ? { AND: [calendarWhere(ctx, f), { id: { in: f.ids } }] } : calendarWhere(ctx, f),
    include: {
      group: { select: { id: true, code: true, deliveryMode: true, branchId: true, branch: { select: { nameAr: true, nameEn: true } }, level: { select: { nameAr: true, nameEn: true, program: { select: { nameAr: true, nameEn: true } } } } } },
      room: { select: { id: true, name: true, nameEn: true } },
      instructor: { select: { instructorProfile: { select: { nameAr: true, nameEn: true } } } },
      sessionPlan: { select: { titleAr: true, titleEn: true } },
    },
    orderBy: { startAt: 'asc' },
    take: 1000,
  });
}

export async function roomBookings(ctx: UserCtx, f: { branchId: string; from: Date; to: Date }) {
  assertCan(ctx.user, 'schedule', 'view');
  return ctx.db.roomBooking.findMany({
    where: { AND: [scopeWhere(ctx.user, 'schedule', 'roomBooking'), { room: { branchId: f.branchId }, startAt: { lt: f.to }, endAt: { gt: f.from } }] },
    include: { room: { select: { name: true, nameEn: true } }, session: { select: { group: { select: { code: true } } } } },
    orderBy: { startAt: 'asc' },
    take: 1000,
  });
}

async function loadSessionForEdit(ctx: UserCtx, sessionId: string) {
  const s = await ctx.db.session.findFirst({ where: { AND: [scopeWhere(ctx.user, 'schedule', 'session'), { id: sessionId }] }, include: { group: true } });
  if (!s) throw new NotFoundError();
  return s;
}

/** Meeting / recording links — instructor on own sessions, Admin/Manager on any (M6, J-I1). */
export async function setSessionLinks(ctx: UserCtx, input: { sessionId: string; meetingUrl?: string | null; recordingUrl?: string | null }) {
  assertCan(ctx.user, 'schedule', 'update');
  const s = await loadSessionForEdit(ctx, input.sessionId);
  return ctx.tx(async (tx) => {
    await setSessionLinksTx(tx, s.id, { meetingUrl: input.meetingUrl, recordingUrl: input.recordingUrl });
    await audit(tx, { actor: ctx.user, module: 'schedule', action: 'session.links', entityType: 'Session', entityId: s.id, before: { meetingUrl: s.meetingUrl, recordingUrl: s.recordingUrl }, after: input, meta: ctx.meta });
  });
}

/** Cancel a session (J-I7). Notifies students; frees the room. Instructor cancellations count against punctuality KPI. */
export async function cancelSession(ctx: UserCtx, input: { sessionId: string; reason: string }) {
  assertCan(ctx.user, 'schedule', 'update');
  if (!['INSTRUCTOR', 'ADMIN', 'MANAGER'].includes(ctx.user.role)) throw new ForbiddenError();
  if (input.reason.trim().length < 3) throw new DomainError('reasonRequired');
  const s = await loadSessionForEdit(ctx, input.sessionId);
  assertTransition(SESSION, s.status, 'CANCELLED');
  return ctx.tx(async (tx) => {
    await cancelSessionTx(tx, s.id, input.reason.trim(), ctx.user.role === 'INSTRUCTOR');
    await audit(tx, { actor: ctx.user, module: 'schedule', action: 'session.cancel', entityType: 'Session', entityId: s.id, before: { status: s.status }, after: { status: 'CANCELLED' }, reason: input.reason, meta: ctx.meta });
    const students = await tx.enrollment.findMany({ where: { groupId: s.groupId, status: 'ACTIVE' }, select: { student: { select: { userId: true } } }, take: 500 });
    for (const st of students) await notify(tx, { userId: st.student.userId, type: 'session.cancelled', title: s.group.code, channels: ['inApp', 'sms'], data: { sessionId: s.id, startAt: s.startAt.toISOString() } });
  });
}

/** Makeup session (D8): new MAKEUP session linked to the cancelled one, conflict-checked. */
export async function createMakeup(ctx: UserCtx, input: { sessionId: string; startAt: Date; endAt: Date; roomId?: string | null }) {
  assertCan(ctx.user, 'schedule', 'create');
  if (input.endAt <= input.startAt) throw new DomainError('validation');
  const s = await loadSessionForEdit(ctx, input.sessionId);
  if (s.status !== 'CANCELLED') throw new DomainError('invalidTransition', { from: s.status, to: 'MAKEUP' }, 409);
  const roomId = s.group.deliveryMode === 'ONLINE' ? null : (input.roomId ?? s.roomId);
  if (roomId) {
    const room = await ctx.db.room.findFirst({ where: { id: roomId, branchId: s.group.branchId, isActive: true } });
    if (!room) throw new NotFoundError();
  }
  return ctx.tx(async (tx) => {
    const instructorId = s.instructorId ?? s.group.instructorId;
    const existing = await loadExistingSlots(tx, ctx.academyId, { instructorIds: instructorId ? [instructorId] : [], roomIds: roomId ? [roomId] : [], from: input.startAt, to: input.endAt });
    const cap = roomId ? (await tx.room.findFirst({ where: { id: roomId } }))?.capacity : undefined;
    const inPerson = await tx.enrollment.count({ where: { groupId: s.groupId, status: 'ACTIVE', attendanceMode: 'IN_PERSON' } });
    const conflicts = detectConflicts({
      candidates: [{ id: 'makeup', groupId: s.groupId, startAt: input.startAt, endAt: input.endAt, instructorId, roomId, branchId: s.group.branchId, mode: s.group.deliveryMode }],
      existing,
      travelMinutes: await travelFn(tx, ctx.academyId),
      roomCapacity: roomId && cap ? new Map([[roomId, cap]]) : undefined,
      inPersonCount: roomId ? inPerson : undefined,
    });
    if (hasBlocking(conflicts)) throw new DomainError('scheduleConflicts', { count: conflicts.length }, 409);
    const m = await createMakeupTx(tx, { of: s, startAt: input.startAt, endAt: input.endAt, roomId, instructorId, bookedById: ctx.user.id });
    await audit(tx, { actor: ctx.user, module: 'schedule', action: 'session.makeup', entityType: 'Session', entityId: m.id, after: { makeupOf: s.id, startAt: input.startAt, roomId }, meta: ctx.meta });
    const students = await tx.enrollment.findMany({ where: { groupId: s.groupId, status: 'ACTIVE' }, select: { student: { select: { userId: true } } }, take: 500 });
    for (const st of students) await notify(tx, { userId: st.student.userId, type: 'session.makeup', title: s.group.code, channels: ['inApp', 'sms'], data: { sessionId: m.id, startAt: input.startAt.toISOString() } });
    return { sessionId: m.id };
  });
}

/** Room booking (J-R5): receptionist own branch / Admin / Manager. Conflict engine validates. */
export async function bookRoom(ctx: UserCtx, input: { roomId: string; startAt: Date; endAt: Date; purpose: 'EVENT' | 'OTHER' | 'MAKEUP'; title: string }) {
  assertCan(ctx.user, 'schedule', 'book');
  if (input.endAt <= input.startAt) throw new DomainError('validation');
  // rooms are scoped by the schedule grant: BRANCH → own branch rooms, ALL → any (same shape as 'room' entity)
  const scoped = await ctx.db.room.findFirst({ where: { AND: [scopeWhere(ctx.user, 'schedule', 'room'), { id: input.roomId, isActive: true, deletedAt: null }] } });
  if (!scoped) throw new NotFoundError();
  return ctx.tx(async (tx) => {
    const existing = await loadExistingSlots(tx, ctx.academyId, { instructorIds: [], roomIds: [scoped.id], from: input.startAt, to: input.endAt });
    const conflicts = detectConflicts({ candidates: [{ id: 'booking', startAt: input.startAt, endAt: input.endAt, roomId: scoped.id, mode: 'IN_PERSON' }], existing, travelMinutes: () => 0 });
    if (hasBlocking(conflicts)) throw new DomainError('scheduleConflicts', { count: conflicts.length }, 409);
    const b = await bookRoomTx(tx, { roomId: scoped.id, startAt: input.startAt, endAt: input.endAt, purpose: input.purpose, title: input.title, bookedById: ctx.user.id });
    await audit(tx, { actor: ctx.user, module: 'schedule', action: 'room.book', entityType: 'RoomBooking', entityId: b.id, after: input, meta: ctx.meta });
    return { bookingId: b.id };
  });
}

/** iCalendar export (M6) — the user's own scoped calendar for the next 120 days. */
export async function icsFor(ctx: UserCtx, academyName: string) {
  const now = new Date();
  const rows = await calendar(ctx, { from: new Date(now.getTime() - 7 * 86400_000), to: new Date(now.getTime() + 55 * 86400_000) });
  const esc = (s: string) => s.replace(/[\\,;]/g, (m) => `\\${m}`).replace(/\n/g, '\\n');
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LMS//Schedule//AR', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${esc(academyName)}`];
  for (const s of rows) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${s.id}@lms`,
      `DTSTAMP:${fmt(now)}`,
      `DTSTART:${fmt(s.startAt)}`,
      `DTEND:${fmt(s.endAt)}`,
      `SUMMARY:${esc(`${s.group.code} · ${s.sessionPlan?.titleEn ?? `Session ${s.index}`}`)}`,
      `LOCATION:${esc(s.meetingUrl ?? s.room?.nameEn ?? s.room?.name ?? s.group.branch.nameEn)}`,
      s.status === 'CANCELLED' ? 'STATUS:CANCELLED' : 'STATUS:CONFIRMED',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
