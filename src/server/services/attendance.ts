/**
 * M7 Attendance. OWNS: Attendance (+ Enrollment absence flags via its own fields).
 * Instructor records within [start − 15 min, end + 48 h]; afterwards only Admin (reason) or Receptionist
 * manual entry (reason). Any change after the first save is audited. Rate = (present + late) / (total − excused).
 */
import type { AttendanceStatus } from '@prisma/client';
import type { UserCtx } from '../ctx';
import type { Tx } from '../db/prisma';
import { assertCan, ForbiddenError, NotFoundError } from '../auth/permissions';
import { scopeWhere } from '../auth/scope';
import { audit } from '../audit/audit';
import { DomainError } from '../core/errors';
import { withIdempotency } from '../core/idempotency';
import { getSettings } from '../settings';
import { notify } from './notifications';
import { markSessionHeldTx } from './groups';
import { releaseOnSessionTx } from './content';

export const OWNS = ['attendance', 'enrollment'] as const;

/** Pure: attendance rate in [0,1] or null when nothing counts. */
/** Same rule as attendanceRate, from DB `groupBy` counts (reports/dashboards at scale — Phase 5). */
export function attendanceRateFromCounts(counts: { status: AttendanceStatus; n: number }[], excusedCountsAsPresent = false): number | null {
  let present = 0;
  let total = 0;
  for (const c of counts) {
    if (c.status === 'EXCUSED') {
      if (excusedCountsAsPresent) {
        present += c.n;
        total += c.n;
      }
      continue;
    }
    total += c.n;
    if (c.status === 'PRESENT' || c.status === 'LATE') present += c.n;
  }
  return total ? present / total : null;
}

export function attendanceRate(marks: { status: AttendanceStatus }[], excusedCountsAsPresent = false): number | null {
  let present = 0;
  let total = 0;
  for (const m of marks) {
    if (m.status === 'EXCUSED') {
      if (excusedCountsAsPresent) {
        present++;
        total++;
      }
      continue;
    }
    total++;
    if (m.status === 'PRESENT' || m.status === 'LATE') present++;
  }
  return total ? present / total : null;
}

/** Pure: absence limit check (M7). limitPercent of the level's sessions; warning at ratio of the limit. */
export function absenceState(absences: number, sessionsCount: number, limitPercent: number, warningRatio: number) {
  const limit = Math.floor((sessionsCount * limitPercent) / 100);
  // D42: warning threshold rounds down (3-absence limit × 0.75 → warn from the 2nd absence, matching docs/01 & the design)
  return { limit, exceeded: absences > limit, warning: absences >= Math.max(1, Math.floor(limit * warningRatio)) && absences <= limit && absences > 0 };
}

export async function sessionRoster(ctx: UserCtx, sessionId: string) {
  assertCan(ctx.user, 'attendance', 'view');
  const s = await ctx.db.session.findFirst({
    where: { AND: [scopeWhere(ctx.user, 'schedule', 'session'), { id: sessionId }] },
    include: {
      group: { include: { level: true, branch: { select: { nameAr: true, nameEn: true } } } },
      room: { select: { name: true, nameEn: true } },
      sessionPlan: { select: { titleAr: true, titleEn: true } },
      attendance: true,
    },
  });
  if (!s) throw new NotFoundError();
  // attendance scope (e.g. head: supervised) is narrower than schedule scope
  const visible = await ctx.db.enrollment.findMany({
    where: { AND: [scopeWhere(ctx.user, 'attendance', 'enrollment'), { groupId: s.groupId, status: { in: ['ACTIVE', 'COMPLETED'] } }] },
    include: { student: { select: { id: true, nameAr: true, nameEn: true, studentCode: true } }, attendance: { select: { status: true } } },
    orderBy: { student: { nameAr: 'asc' } },
    take: 500,
  });
  if (!visible.length && ctx.user.role !== 'INSTRUCTOR') {
    const any = await ctx.db.enrollment.count({ where: { groupId: s.groupId } });
    if (any) throw new NotFoundError();
  }
  const marks = new Map(s.attendance.map((a) => [a.enrollmentId, a]));
  return {
    session: s,
    rows: visible.map((e) => ({
      enrollmentId: e.id,
      student: e.student,
      mode: e.attendanceMode,
      mark: marks.get(e.id) ?? null,
      absences: e.attendance.filter((a) => a.status === 'ABSENT').length,
      absenceExceeded: e.absenceExceeded,
    })),
  };
}

export interface SaveAttendanceInput {
  sessionId: string;
  marks: { enrollmentId: string; status: AttendanceStatus; note?: string }[];
  reason?: string;
  idempotencyKey?: string;
}

export async function saveAttendance(ctx: UserCtx, input: SaveAttendanceInput) {
  assertCan(ctx.user, 'attendance', 'record');
  const role = ctx.user.role;
  if (role !== 'INSTRUCTOR' && role !== 'ADMIN' && role !== 'RECEPTIONIST') throw new ForbiddenError();
  if (role === 'RECEPTIONIST' && !input.reason?.trim()) throw new DomainError('reasonRequired'); // J-R6 manual entry
  return ctx.tx((tx) =>
    withIdempotency(tx, input.idempotencyKey, 'attendance.save', async () => {
      const settings = await getSettings(tx);
      const s = await tx.session.findFirst({
        where: { AND: [scopeWhere(ctx.user, 'attendance', 'session'), { id: input.sessionId }] },
        include: { group: { include: { level: true } }, attendance: true },
      });
      if (!s) throw new NotFoundError();
      if (s.status === 'CANCELLED') throw new DomainError('sessionCancelled', {}, 409);
      const now = Date.now();
      const opens = s.startAt.getTime() - settings['attendance.recordWindowBeforeMinutes'] * 60_000;
      const closes = s.endAt.getTime() + settings['attendance.recordWindowAfterHours'] * 3600_000;
      if (role === 'INSTRUCTOR' && (now < opens || now > closes)) throw new DomainError('attendanceWindowClosed', {}, 409);
      const existing = new Map(s.attendance.map((a) => [a.enrollmentId, a]));
      const changing = input.marks.some((m) => existing.has(m.enrollmentId) && existing.get(m.enrollmentId)!.status !== m.status);
      if (role === 'ADMIN' && changing && !input.reason?.trim()) throw new DomainError('reasonRequired');

      const valid = new Set((await tx.enrollment.findMany({ where: { groupId: s.groupId, status: 'ACTIVE' }, select: { id: true }, take: 1000 })).map((e) => e.id));
      const enrollModes = new Map((await tx.enrollment.findMany({ where: { id: { in: input.marks.map((m) => m.enrollmentId) } }, select: { id: true, attendanceMode: true } })).map((e) => [e.id, e.attendanceMode]));
      let changed = 0;
      for (const m of input.marks) {
        if (!valid.has(m.enrollmentId)) throw new NotFoundError();
        const cur = existing.get(m.enrollmentId);
        if (!cur) {
          await tx.attendance.create({ data: { sessionId: s.id, enrollmentId: m.enrollmentId, status: m.status, note: m.note ?? null, mode: enrollModes.get(m.enrollmentId) ?? 'IN_PERSON', recordedById: ctx.user.id } });
          if (role === 'RECEPTIONIST' || (role === 'ADMIN' && s.attendance.length > 0)) {
            await audit(tx, { actor: ctx.user, module: 'attendance', action: 'attendance.manual', entityType: 'Attendance', entityId: `${s.id}:${m.enrollmentId}`, after: { status: m.status }, reason: input.reason, meta: ctx.meta });
          }
        } else if (cur.status !== m.status || (m.note ?? null) !== cur.note) {
          const r = await tx.attendance.updateMany({ where: { id: cur.id, version: cur.version }, data: { status: m.status, note: m.note ?? null, recordedById: ctx.user.id, version: { increment: 1 } } });
          if (r.count !== 1) throw new DomainError('conflict', {}, 409);
          await audit(tx, { actor: ctx.user, module: 'attendance', action: 'attendance.edit', entityType: 'Attendance', entityId: cur.id, before: { status: cur.status, note: cur.note }, after: { status: m.status, note: m.note ?? null }, reason: input.reason, meta: ctx.meta });
          changed++;
        }
      }
      if (s.status === 'SCHEDULED' || s.status === 'MAKEUP') {
        await markSessionHeldTx(tx, s.id, s.actualStartAt ?? new Date());
        await releaseOnSessionTx(tx, s.groupId, s.sessionPlanId); // M8: ON_SESSION content opens when the session is held
      }
      await updateAbsenceFlags(tx, s.groupId, s.group.level.sessionsCount, s.group.level.absenceLimitPercent ?? settings['attendance.absenceLimitPercent'], settings['attendance.absenceWarningRatio']);
      return { saved: input.marks.length, changed };
    }),
  );
}

async function updateAbsenceFlags(tx: Tx, groupId: string, sessionsCount: number, limitPercent: number, warningRatio: number) {
  const enrollments = await tx.enrollment.findMany({
    where: { groupId, status: 'ACTIVE' },
    include: { attendance: { where: { status: 'ABSENT' }, select: { id: true } }, student: { select: { userId: true, homeBranchId: true } }, group: { select: { code: true, branchId: true } } },
    take: 1000,
  });
  for (const e of enrollments) {
    const st = absenceState(e.attendance.length, sessionsCount, limitPercent, warningRatio);
    const recs = async () => tx.user.findMany({ where: { role: 'RECEPTIONIST', branchId: e.student.homeBranchId, isActive: true }, select: { id: true }, take: 10 });
    if (st.exceeded && !e.absenceExceeded) {
      await tx.enrollment.update({ where: { id: e.id }, data: { absenceExceeded: true } });
      await notify(tx, { userId: e.student.userId, type: 'absence.exceeded', title: e.group.code, data: { absences: e.attendance.length, limit: st.limit } });
      for (const r of await recs()) await notify(tx, { userId: r.id, type: 'absence.exceeded', title: e.group.code, data: { enrollmentId: e.id } });
      const heads = await tx.user.findMany({ where: { role: 'HEAD_INSTRUCTOR', isActive: true }, select: { id: true }, take: 10 });
      for (const h of heads) await notify(tx, { userId: h.id, type: 'absence.exceeded', title: e.group.code, data: { enrollmentId: e.id } });
    } else if (st.warning && !e.absenceWarnedAt) {
      await tx.enrollment.update({ where: { id: e.id }, data: { absenceWarnedAt: new Date() } });
      await notify(tx, { userId: e.student.userId, type: 'absence.warning', title: e.group.code, channels: ['inApp', 'sms'], data: { absences: e.attendance.length, limit: st.limit } });
      for (const r of await recs()) await notify(tx, { userId: r.id, type: 'absence.warning', title: e.group.code, data: { enrollmentId: e.id } });
    } else if (!st.exceeded && e.absenceExceeded) {
      await tx.enrollment.update({ where: { id: e.id }, data: { absenceExceeded: false } }); // corrected marks
    }
  }
}

/** Per-enrollment attendance summary (student file / student home). */
export async function enrollmentAttendance(ctx: UserCtx, studentId?: string) {
  assertCan(ctx.user, 'attendance', 'view');
  const settings = await getSettings(ctx.db, ctx.academyId);
  const enr = await ctx.db.enrollment.findMany({
    where: { AND: [scopeWhere(ctx.user, 'attendance', 'enrollment'), studentId ? { studentId } : {}, { status: { in: ['ACTIVE', 'COMPLETED'] } }] },
    include: { attendance: { select: { status: true } }, group: { select: { code: true, level: { select: { sessionsCount: true, absenceLimitPercent: true } } } } },
    take: 50,
  });
  return enr.map((e) => {
    const absences = e.attendance.filter((a) => a.status === 'ABSENT').length;
    const st = absenceState(absences, e.group.level.sessionsCount, e.group.level.absenceLimitPercent ?? settings['attendance.absenceLimitPercent'], settings['attendance.absenceWarningRatio']);
    return { enrollmentId: e.id, groupCode: e.group.code, rate: attendanceRate(e.attendance, settings['attendance.excusedCountsAsPresent']), absences, limit: st.limit, warning: st.warning, exceeded: st.exceeded };
  });
}
