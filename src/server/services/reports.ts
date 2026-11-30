/**
 * M15 Reports (docs/09 §3). Read-only; each report reads through the scope layer of the module that owns its data,
 * so a role only ever sees its own branch / supervised / own groups / self. Exports run as jobs (report.export),
 * written with formula-injection–safe cells (excel/sheet.ts `safeCell`), behind step-up.
 */
import type { AttendanceStatus, Prisma, Role } from '@prisma/client';
import type { UserCtx } from '../ctx';
import { makeCtx } from '../ctx';
import { tenantDb } from '../db/prisma';
import { assertCan, can, hasModule, NotFoundError, type Module } from '../auth/permissions';
import { scopeWhere } from '../auth/scope';
import { audit } from '../audit/audit';
import { handlers, tracked } from '../jobs/handlers';
import { startTrackedJob } from '../jobs/enqueue';
import { buildWorkbook } from '../excel/sheet';
import { makeKey, putTenantObject } from '../storage/storage';
import { getSettings } from '../settings';
import { log } from '../observability/logger';
import { limit } from '../security/rate-limit';
import { LARGE_EXPORT_ROWS, securityAlert } from '../security/alerts';
import { DomainError } from '../core/errors';
import { attendanceRate, attendanceRateFromCounts } from './attendance';
import { weightedTotal, type SchemeComponent } from './grades';
import { band } from './kpi-calc';

export type ReportKey = 'attendance' | 'academic' | 'revenue' | 'overdue' | 'dailyCash' | 'occupancy' | 'branches' | 'kpis' | 'funnel' | 'certificates' | 'studentProgress';

/** Who may run which report (docs/09 §3), and which module's scope governs the data. */
export const REPORTS: Record<ReportKey, { roles: Role[]; module: Module; chart: 'bar' | 'line' | null }> = {
  attendance: { roles: ['ADMIN', 'MANAGER', 'HEAD_INSTRUCTOR', 'INSTRUCTOR', 'RECEPTIONIST', 'STUDENT'], module: 'attendance', chart: 'bar' },
  academic: { roles: ['ADMIN', 'MANAGER', 'HEAD_INSTRUCTOR', 'INSTRUCTOR'], module: 'grades', chart: 'bar' },
  revenue: { roles: ['ADMIN', 'MANAGER'], module: 'payments', chart: 'line' },
  overdue: { roles: ['ADMIN', 'MANAGER', 'RECEPTIONIST'], module: 'payments', chart: 'bar' },
  dailyCash: { roles: ['MANAGER', 'RECEPTIONIST'], module: 'payments', chart: 'bar' },
  occupancy: { roles: ['ADMIN', 'MANAGER', 'RECEPTIONIST'], module: 'groups', chart: 'bar' },
  branches: { roles: ['ADMIN', 'MANAGER'], module: 'branches', chart: 'bar' },
  kpis: { roles: ['ADMIN', 'MANAGER', 'HEAD_INSTRUCTOR', 'INSTRUCTOR'], module: 'kpis', chart: 'bar' },
  funnel: { roles: ['ADMIN', 'MANAGER', 'RECEPTIONIST'], module: 'registration', chart: 'bar' },
  certificates: { roles: ['ADMIN', 'MANAGER', 'HEAD_INSTRUCTOR'], module: 'certificates', chart: 'bar' },
  studentProgress: { roles: ['ADMIN', 'MANAGER', 'HEAD_INSTRUCTOR', 'INSTRUCTOR', 'RECEPTIONIST', 'STUDENT'], module: 'attendance', chart: null },
};

export function reportsFor(user: UserCtx['user']): ReportKey[] {
  if (!hasModule(user, 'reports') || !can(user, 'reports', 'view')) return [];
  return (Object.keys(REPORTS) as ReportKey[]).filter((k) => REPORTS[k].roles.includes(user.role) && hasModule(user, REPORTS[k].module));
}

export interface ReportFilters {
  branchId?: string;
  programId?: string;
  levelId?: string;
  groupId?: string;
  instructorId?: string;
  from?: Date;
  to?: Date;
  cycleId?: string;
}

export type Cell = string | number | null;
export interface ReportResult {
  key: ReportKey;
  columns: string[];
  rows: Record<string, Cell>[];
  chart: { type: 'bar' | 'line'; x: string; series: string[] } | null;
  summary: Record<string, Cell>;
}

const MAX = 20_000;
const r2 = (x: number) => Math.round(x * 100) / 100;
const pct = (n: number, d: number) => (d ? r2((n / d) * 100) : null);

function groupFilter(f: ReportFilters): Prisma.GroupWhereInput {
  return {
    ...(f.branchId ? { branchId: f.branchId } : {}),
    ...(f.levelId ? { levelId: f.levelId } : {}),
    ...(f.programId ? { level: { programId: f.programId } } : {}),
    ...(f.groupId ? { id: f.groupId } : {}),
    ...(f.instructorId ? { instructorId: f.instructorId } : {}),
  };
}
const range = (f: ReportFilters, defDays = 90) => ({ gte: f.from ?? new Date(Date.now() - defDays * 86400_000), lte: f.to ?? new Date() });

export async function runReport(ctx: UserCtx, key: ReportKey, f: ReportFilters): Promise<ReportResult> {
  assertCan(ctx.user, 'reports', 'view');
  const def = REPORTS[key];
  if (!def || !reportsFor(ctx.user).includes(key)) throw new NotFoundError();
  const settings = await getSettings(ctx.db, ctx.academyId);
  const m = def.module;

  switch (key) {
    case 'attendance': {
      const groups = await ctx.db.group.findMany({ where: { AND: [scopeWhere(ctx.user, m, 'group'), groupFilter(f)] }, select: { id: true, code: true, level: { select: { sessionsCount: true } } }, take: 500 });
      // DB-side aggregation (Phase 5 perf pass): counts per enrollment × status, then fold per group.
      const agg = await ctx.db.attendance.groupBy({ by: ['enrollmentId', 'status'], where: { AND: [scopeWhere(ctx.user, m, 'attendance'), { session: { groupId: { in: groups.map((g) => g.id) }, startAt: range(f) } }] }, _count: { _all: true } });
      const enrIds = [...new Set(agg.map((x) => x.enrollmentId))];
      const enrs = enrIds.length ? await ctx.db.enrollment.findMany({ where: { id: { in: enrIds } }, select: { id: true, groupId: true, absenceExceeded: true }, take: enrIds.length }) : [];
      const enrById = new Map(enrs.map((e) => [e.id, e]));
      const per = new Map<string, { counts: Record<string, number>; over: Set<string> }>();
      const excused = settings['attendance.excusedCountsAsPresent'];
      for (const x of agg) {
        const e = enrById.get(x.enrollmentId);
        if (!e) continue;
        const g = per.get(e.groupId) ?? per.set(e.groupId, { counts: {}, over: new Set() }).get(e.groupId)!;
        g.counts[x.status] = (g.counts[x.status] ?? 0) + x._count._all;
        if (e.absenceExceeded) g.over.add(e.id);
      }
      const asList = (c: Record<string, number>) => Object.entries(c).map(([status, n]) => ({ status: status as AttendanceStatus, n }));
      const totals: Record<string, number> = {};
      const rows = groups.map((g) => {
        const c = per.get(g.id)?.counts ?? {};
        for (const [k, v] of Object.entries(c)) totals[k] = (totals[k] ?? 0) + v;
        const rate = attendanceRateFromCounts(asList(c), excused);
        const marks = Object.values(c).reduce((s2, v) => s2 + v, 0);
        return { group: g.code, marks, present: c.PRESENT ?? 0, late: c.LATE ?? 0, absent: c.ABSENT ?? 0, excused: c.EXCUSED ?? 0, rate: rate === null ? null : r2(rate * 100), overLimit: per.get(g.id)?.over.size ?? 0 };
      }).filter((r) => r.marks > 0);
      const all = attendanceRateFromCounts(asList(totals), excused);
      return { key, columns: ['group', 'marks', 'present', 'late', 'absent', 'excused', 'rate', 'overLimit'], rows, chart: { type: 'bar', x: 'group', series: ['rate'] }, summary: { rate: all === null ? null : r2(all * 100), overLimit: rows.reduce((s, r) => s + r.overLimit, 0) } };
    }

    case 'academic': {
      const groups = await ctx.db.group.findMany({ where: { AND: [scopeWhere(ctx.user, m, 'group'), groupFilter(f)] }, select: { id: true, code: true, gradeSchemeSnapshot: true, level: { select: { minFinalGradePercent: true } } }, take: 300 });
      const entries = await ctx.db.gradeEntry.findMany({ where: { AND: [scopeWhere(ctx.user, m, 'gradeEntry'), { status: 'APPROVED', groupId: { in: groups.map((g) => g.id) } }] }, select: { groupId: true, studentId: true, componentKey: true, scorePercent: true }, take: MAX });
      const dist = [0, 0, 0, 0, 0]; // <50, 50-59, 60-69, 70-84, 85+
      const entriesByGroup = new Map<string, typeof entries>();
      for (const e of entries) (entriesByGroup.get(e.groupId) ?? entriesByGroup.set(e.groupId, []).get(e.groupId)!).push(e);
      const rows = groups.map((g) => {
        const scheme = g.gradeSchemeSnapshot as unknown as SchemeComponent[];
        const ge = entriesByGroup.get(g.id) ?? [];
        const byStudent = new Map<string, Record<string, number[]>>();
        for (const e of ge) ((byStudent.get(e.studentId) ?? byStudent.set(e.studentId, {}).get(e.studentId)!)[e.componentKey] ??= []).push(e.scorePercent);
        const totals = [...byStudent.values()].map((c) => weightedTotal(scheme, c).total).filter((x): x is number => x !== null);
        for (const t of totals) dist[t < 50 ? 0 : t < 60 ? 1 : t < 70 ? 2 : t < 85 ? 3 : 4]++;
        const comp = Object.fromEntries(scheme.map((c) => {
          const xs = ge.filter((e) => e.componentKey === c.key).map((e) => e.scorePercent);
          return [`c_${c.key}`, xs.length ? r2(xs.reduce((s, x) => s + x, 0) / xs.length) : null];
        }));
        return { group: g.code, students: totals.length, avg: totals.length ? r2(totals.reduce((s, x) => s + x, 0) / totals.length) : null, passRate: pct(totals.filter((t) => t >= g.level.minFinalGradePercent).length, totals.length), ...comp };
      }).filter((r) => r.students > 0);
      const compCols = [...new Set(rows.flatMap((r) => Object.keys(r).filter((k) => k.startsWith('c_'))))];
      return { key, columns: ['group', 'students', 'avg', 'passRate', ...compCols], rows, chart: { type: 'bar', x: 'group', series: ['avg', 'passRate'] }, summary: { d_lt50: dist[0], d_50: dist[1], d_60: dist[2], d_70: dist[3], d_85: dist[4] } };
    }

    case 'revenue': {
      const rg = range(f, 365);
      const branchWhere = f.branchId ? { branchId: f.branchId } : {};
      const [pays, insts, plans] = await Promise.all([
        ctx.db.payment.findMany({ where: { AND: [scopeWhere(ctx.user, m, 'payment'), { voidedAt: null, paidAt: rg, ...branchWhere }, f.programId ? { feePlan: { enrollment: { group: { level: { programId: f.programId } } } } } : {}] }, select: { amount: true, paidAt: true, method: true }, take: MAX }),
        ctx.db.installment.findMany({ where: { AND: [scopeWhere(ctx.user, m, 'installment'), { dueDate: rg }, f.branchId ? { feePlan: { enrollment: { group: { branchId: f.branchId } } } } : {}, f.programId ? { feePlan: { enrollment: { group: { level: { programId: f.programId } } } } } : {}] }, select: { amount: true, dueDate: true }, take: MAX }),
        ctx.db.feePlan.findMany({ where: { AND: [scopeWhere(ctx.user, m, 'feePlan'), { createdAt: rg, discountStatus: 'APPROVED' }] }, select: { listPrice: true, netAmount: true }, take: MAX }),
      ]);
      const month = (d: Date) => d.toISOString().slice(0, 7);
      const months = [...new Set([...pays.map((p) => month(p.paidAt)), ...insts.map((i) => month(i.dueDate))])].sort();
      const rows = months.map((mo) => ({ month: mo, collected: pays.filter((p) => month(p.paidAt) === mo).reduce((s, p) => s + p.amount, 0), expected: insts.filter((i) => month(i.dueDate) === mo).reduce((s, i) => s + i.amount, 0) }));
      const byMethod = Object.fromEntries(['CASH', 'BANK_TRANSFER', 'WALLET', 'CARD_POS', 'OTHER'].map((k) => [`m_${k}`, pays.filter((p) => p.method === k).reduce((s, p) => s + p.amount, 0)]));
      return { key, columns: ['month', 'collected', 'expected'], rows, chart: { type: 'line', x: 'month', series: ['collected', 'expected'] }, summary: { collected: rows.reduce((s, r) => s + r.collected, 0), expected: rows.reduce((s, r) => s + r.expected, 0), discounts: plans.reduce((s, p) => s + (p.listPrice - p.netAmount), 0), ...byMethod } };
    }

    case 'overdue': {
      const now = Date.now();
      const insts = await ctx.db.installment.findMany({
        where: { AND: [scopeWhere(ctx.user, m, 'installment'), { status: { in: ['OVERDUE', 'PARTIAL', 'PENDING'] }, dueDate: { lt: new Date() } }, f.branchId ? { feePlan: { enrollment: { student: { homeBranchId: f.branchId } } } } : {}, f.groupId ? { feePlan: { enrollment: { groupId: f.groupId } } } : {}] },
        select: { amount: true, paidAmount: true, dueDate: true, number: true, feePlan: { select: { enrollment: { select: { group: { select: { code: true } }, student: { select: { nameAr: true, nameEn: true, studentCode: true, user: { select: { phone: true } } } } } } } } },
        orderBy: { dueDate: 'asc' },
        take: 5000,
      });
      const rows = insts.filter((i) => i.amount > i.paidAmount).map((i) => {
        const days = Math.floor((now - i.dueDate.getTime()) / 86400_000);
        const s = i.feePlan.enrollment.student;
        return { student: s.nameAr, studentEn: s.nameEn, code: s.studentCode, phone: s.user?.phone ?? '', group: i.feePlan.enrollment.group.code, installment: i.number, dueDate: i.dueDate.toISOString().slice(0, 10), days, bucket: days <= 30 ? '0-30' : days <= 60 ? '31-60' : '60+', remaining: i.amount - i.paidAmount };
      });
      const sumB = (b: string) => rows.filter((r) => r.bucket === b).reduce((s, r) => s + r.remaining, 0);
      return { key, columns: ['student', 'code', 'phone', 'group', 'installment', 'dueDate', 'days', 'bucket', 'remaining'], rows, chart: { type: 'bar', x: 'bucket', series: ['remaining'] }, summary: { b0: sumB('0-30'), b31: sumB('31-60'), b60: sumB('60+'), count: rows.length } };
    }

    case 'dailyCash': {
      const own = ctx.user.role === 'RECEPTIONIST' ? { recordedById: ctx.user.id } : {};
      const pays = await ctx.db.payment.findMany({ where: { AND: [scopeWhere(ctx.user, m, 'payment'), { voidedAt: null, paidAt: range(f, 7), ...own }, f.branchId ? { branchId: f.branchId } : {}] }, select: { amount: true, paidAt: true, method: true, recordedById: true }, take: MAX });
      const staff = await ctx.db.user.findMany({ where: { id: { in: [...new Set(pays.map((p) => p.recordedById))] } }, select: { id: true, email: true, staffProfile: { select: { nameAr: true } } }, take: 200 });
      const nameOf = (id: string) => { const u = staff.find((x) => x.id === id); return u?.staffProfile?.nameAr ?? u?.email ?? ''; };
      const tz = settings['academy.timezone'];
      const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz });
      const byKey = new Map<string, typeof pays>();
      for (const p of pays) {
        const k = `${dayFmt.format(p.paidAt)}|${nameOf(p.recordedById)}`;
        byKey.set(k, [...(byKey.get(k) ?? []), p]);
      }
      const keys = [...byKey.keys()].sort().reverse();
      const rows = keys.map((k) => {
        const ps = byKey.get(k)!;
        const [day, by] = k.split('|');
        const per = (mm: string) => ps.filter((p) => p.method === mm).reduce((s, p) => s + p.amount, 0);
        return { day, receptionist: by, CASH: per('CASH'), BANK_TRANSFER: per('BANK_TRANSFER'), WALLET: per('WALLET'), CARD_POS: per('CARD_POS'), OTHER: per('OTHER'), total: ps.reduce((s, p) => s + p.amount, 0), count: ps.length };
      });
      return { key, columns: ['day', 'receptionist', 'CASH', 'BANK_TRANSFER', 'WALLET', 'CARD_POS', 'OTHER', 'total', 'count'], rows, chart: { type: 'bar', x: 'day', series: ['total'] }, summary: { total: rows.reduce((s, r) => s + r.total, 0) } };
    }

    case 'occupancy': {
      const groups = await ctx.db.group.findMany({ where: { AND: [scopeWhere(ctx.user, m, 'group'), groupFilter(f), { status: { in: ['OPEN', 'RUNNING'] }, deletedAt: null }] }, select: { code: true, capacity: true, branchId: true, _count: { select: { enrollments: { where: { status: 'ACTIVE' } }, waiting: { where: { status: 'WAITING' } } } } }, take: 1000 });
      const rows = groups.map((g) => ({ group: g.code, capacity: g.capacity, enrolled: g._count.enrollments, waiting: g._count.waiting, occupancy: pct(g._count.enrollments, g.capacity) }));
      const rg = range(f, 30);
      const rooms = await ctx.db.room.findMany({ where: { AND: [scopeWhere(ctx.user, 'branches', 'room'), f.branchId ? { branchId: f.branchId } : {}, { isActive: true }] }, select: { id: true }, take: 500 }).catch(() => [] as { id: string }[]);
      const bookings = rooms.length ? await ctx.db.roomBooking.findMany({ where: { roomId: { in: rooms.map((r) => r.id) }, startAt: rg }, select: { startAt: true, endAt: true }, take: MAX }) : [];
      const bookedH = bookings.reduce((s, b) => s + (b.endAt.getTime() - b.startAt.getTime()) / 3600_000, 0);
      const days = Math.max(1, Math.round((rg.lte.getTime() - rg.gte.getTime()) / 86400_000));
      return { key, columns: ['group', 'capacity', 'enrolled', 'waiting', 'occupancy'], rows, chart: { type: 'bar', x: 'group', series: ['occupancy'] }, summary: { occupancy: pct(rows.reduce((s, r) => s + r.enrolled, 0), rows.reduce((s, r) => s + r.capacity, 0)), roomUtilization: rooms.length ? pct(bookedH, rooms.length * days * 12) : null, waiting: rows.reduce((s, r) => s + r.waiting, 0) } };
    }

    case 'branches': {
      const rg = range(f, 30);
      const branches = await ctx.db.branch.findMany({ where: { isActive: true }, select: { id: true, nameAr: true, nameEn: true, code: true }, take: 100 });
      const cycle = await ctx.db.kpiCycle.findFirst({ where: { status: 'PUBLISHED' }, orderBy: { endDate: 'desc' } });
      const rows = [];
      for (const b of branches) {
        const [students, revenue, groups, marks, kpis] = await Promise.all([
          ctx.db.enrollment.count({ where: { status: 'ACTIVE', group: { branchId: b.id } } }),
          ctx.db.payment.aggregate({ where: { branchId: b.id, voidedAt: null, paidAt: rg }, _sum: { amount: true } }),
          ctx.db.group.findMany({ where: { branchId: b.id, status: { in: ['OPEN', 'RUNNING'] } }, select: { capacity: true, _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } } }, take: 500 }),
          ctx.db.attendance.groupBy({ by: ['status'], where: { session: { group: { branchId: b.id }, startAt: rg } }, _count: { _all: true } }),
          cycle ? ctx.db.kpiResult.aggregate({ where: { cycleId: cycle.id, instructor: { instructedGroups: { some: { branchId: b.id } } } }, _avg: { totalScore: true } }) : Promise.resolve(null),
        ]);
        const rate = attendanceRateFromCounts(marks.map((x) => ({ status: x.status, n: x._count._all })), settings['attendance.excusedCountsAsPresent']);
        rows.push({ branch: b.nameAr, branchEn: b.nameEn, students, revenue: revenue._sum.amount ?? 0, occupancy: pct(groups.reduce((s, g) => s + g._count.enrollments, 0), groups.reduce((s, g) => s + g.capacity, 0)), attendance: rate === null ? null : r2(rate * 100), avgKpi: kpis?._avg.totalScore != null ? r2(kpis._avg.totalScore) : null });
      }
      return { key, columns: ['branch', 'students', 'revenue', 'occupancy', 'attendance', 'avgKpi'], rows, chart: { type: 'bar', x: 'branch', series: ['occupancy', 'attendance'] }, summary: {} };
    }

    case 'kpis': {
      const cycle = f.cycleId ? await ctx.db.kpiCycle.findFirst({ where: { id: f.cycleId } }) : await ctx.db.kpiCycle.findFirst({ where: ctx.user.role === 'INSTRUCTOR' ? { status: 'PUBLISHED' } : { status: { in: ['CALCULATED', 'PUBLISHED'] } }, orderBy: { endDate: 'desc' } });
      if (!cycle) return { key, columns: [], rows: [], chart: null, summary: {} };
      const res = await ctx.db.kpiResult.findMany({ where: { AND: [scopeWhere(ctx.user, m, 'kpiResult'), { cycleId: cycle.id }, f.levelId ? { levelId: f.levelId } : {}, f.instructorId ? { instructorId: f.instructorId } : {}] }, include: { instructor: { select: { instructorProfile: { select: { nameAr: true, nameEn: true } } } } }, orderBy: [{ levelId: 'asc' }, { rankInPeer: 'asc' }], take: 2000 });
      const levels = await ctx.db.level.findMany({ where: { id: { in: res.map((r) => r.levelId).filter((x): x is string => Boolean(x)) } }, select: { id: true, nameAr: true, program: { select: { code: true } } }, take: 200 });
      const rows = res.map((r) => {
        const lv = levels.find((l) => l.id === r.levelId);
        return { instructor: r.instructor.instructorProfile?.nameAr ?? '', instructorEn: r.instructor.instructorProfile?.nameEn ?? '', peer: lv ? `${lv.program.code} · ${lv.nameAr}` : '', total: r.totalScore, rank: r.rankInPeer, band: band(r.totalScore) };
      });
      return { key, columns: ['instructor', 'peer', 'total', 'rank', 'band'], rows, chart: { type: 'bar', x: 'instructor', series: ['total'] }, summary: { cycle: cycle.name, status: cycle.status } };
    }

    case 'funnel': {
      const reqs = await ctx.db.registrationRequest.findMany({ where: { AND: [scopeWhere(ctx.user, m, 'registrationRequest'), { createdAt: range(f, 180) }, f.branchId ? { preferredBranchId: f.branchId } : {}, f.programId ? { programId: f.programId } : {}] }, select: { status: true, source: true }, take: MAX });
      const statuses = ['NEW', 'CONTACTED', 'PLACEMENT_SCHEDULED', 'ACCEPTED', 'ENROLLED', 'REJECTED', 'CANCELLED'];
      const rows = statuses.map((s) => ({ status: s, count: reqs.filter((r) => r.status === s).length, PUBLIC_FORM: reqs.filter((r) => r.status === s && r.source === 'PUBLIC_FORM').length, PHONE: reqs.filter((r) => r.status === s && r.source === 'PHONE').length, WALK_IN: reqs.filter((r) => r.status === s && r.source === 'WALK_IN').length }));
      const converted = reqs.filter((r) => r.status === 'ENROLLED' || r.status === 'ACCEPTED').length;
      return { key, columns: ['status', 'count', 'PUBLIC_FORM', 'PHONE', 'WALK_IN'], rows, chart: { type: 'bar', x: 'status', series: ['count'] }, summary: { total: reqs.length, conversion: pct(converted, reqs.length) } };
    }

    case 'certificates': {
      const certs = await ctx.db.certificate.findMany({ where: { AND: [scopeWhere(ctx.user, m, 'certificate'), f.groupId ? { enrollment: { groupId: f.groupId } } : {}, f.branchId ? { enrollment: { group: { branchId: f.branchId } } } : {}] }, select: { status: true, enrollment: { select: { group: { select: { code: true } } } } }, take: MAX });
      const codes = [...new Set(certs.map((c) => c.enrollment.group.code))].sort();
      const st = ['ELIGIBLE', 'NOMINATED', 'REJECTED', 'ISSUED', 'HANDED_OVER', 'REVOKED'];
      const rows = codes.map((code) => ({ group: code, ...Object.fromEntries(st.map((s) => [s, certs.filter((c) => c.enrollment.group.code === code && c.status === s).length])) }));
      return { key, columns: ['group', ...st], rows, chart: { type: 'bar', x: 'group', series: ['ISSUED', 'HANDED_OVER'] }, summary: Object.fromEntries(st.map((s) => [s, certs.filter((c) => c.status === s).length])) };
    }

    case 'studentProgress': {
      // staff must narrow to a group (bounded); students get their own enrollments
      if (ctx.user.role !== 'STUDENT' && !f.groupId) return { key, columns: [], rows: [], chart: null, summary: { needsGroup: 1 } };
      const enr = await ctx.db.enrollment.findMany({
        where: { AND: [scopeWhere(ctx.user, m, 'enrollment'), { status: { in: ['ACTIVE', 'COMPLETED'] } }, f.groupId ? { groupId: f.groupId } : {}] },
        select: { id: true, studentId: true, groupId: true, student: { select: { nameAr: true, nameEn: true, studentCode: true } }, group: { select: { code: true, gradeSchemeSnapshot: true } }, attendance: { select: { status: true } }, feePlan: { select: { installments: { select: { amount: true, paidAmount: true } } } } },
        take: 500,
      });
      const showGrades = hasModule(ctx.user, 'grades'); // receptionist: no academic data
      const showDues = hasModule(ctx.user, 'payments');
      const [entries, released, views] = await Promise.all([
        showGrades ? ctx.db.gradeEntry.findMany({ where: { AND: [scopeWhere(ctx.user, 'grades', 'gradeEntry'), { status: 'APPROVED', groupId: { in: enr.map((e) => e.groupId) } }] }, select: { groupId: true, studentId: true, componentKey: true, scorePercent: true }, take: MAX }) : Promise.resolve([]),
        hasModule(ctx.user, 'content') ? ctx.db.contentItem.groupBy({ by: ['groupId'], where: { groupId: { in: enr.map((e) => e.groupId) }, status: 'APPROVED', releaseAt: { lte: new Date() } }, _count: { _all: true } }) : Promise.resolve([]),
        hasModule(ctx.user, 'content') ? ctx.db.contentView.groupBy({ by: ['studentId'], where: { studentId: { in: enr.map((e) => e.studentId) }, content: { groupId: { in: enr.map((e) => e.groupId) } } }, _count: { _all: true } }) : Promise.resolve([]),
      ]);
      const rows = enr.map((e) => {
        const scheme = e.group.gradeSchemeSnapshot as unknown as SchemeComponent[];
        const byComp: Record<string, number[]> = {};
        for (const x of entries) if (x.groupId === e.groupId && x.studentId === e.studentId) (byComp[x.componentKey] ??= []).push(x.scorePercent);
        const rate = attendanceRate(e.attendance, settings['attendance.excusedCountsAsPresent']);
        const rel = (released as { groupId: string; _count: { _all: number } }[]).find((x) => x.groupId === e.groupId)?._count._all ?? 0;
        const seen = (views as { studentId: string; _count: { _all: number } }[]).find((x) => x.studentId === e.studentId)?._count._all ?? 0;
        return {
          student: e.student.nameAr, studentEn: e.student.nameEn, code: e.student.studentCode, group: e.group.code,
          attendance: rate === null ? null : r2(rate * 100),
          content: rel ? pct(Math.min(seen, rel), rel) : null,
          ...(showGrades ? { grade: weightedTotal(scheme, byComp).total } : {}),
          ...(showDues ? { dues: e.feePlan ? e.feePlan.installments.reduce((s, i) => s + Math.max(0, i.amount - i.paidAmount), 0) : 0 } : {}),
        };
      });
      return { key, columns: ['student', 'code', 'group', 'attendance', 'content', ...(showGrades ? ['grade'] : []), ...(showDues ? ['dues'] : [])], rows, chart: null, summary: {} };
    }
  }
}

/* ───────────── export (job) ───────────── */

export async function startReportExport(ctx: UserCtx, key: ReportKey, f: ReportFilters) {
  assertCan(ctx.user, 'reports', 'export');
  if (!reportsFor(ctx.user).includes(key)) throw new NotFoundError();
  if ((await limit(ctx.academyId, 'export', ctx.user.id)).limited) throw new DomainError('rateLimited', {}, 429);
  const job = await startTrackedJob(ctx.academyId, 'report.export', ctx.user.id, { key, filters: f } as unknown as Prisma.InputJsonValue);
  await audit(ctx.db, { actor: ctx.user, module: 'reports', action: 'report.export', entityType: 'BackgroundJob', entityId: job.id, after: { key, filters: f }, meta: ctx.meta });
  log.security('export.started', { academyId: ctx.academyId, userId: ctx.user.id, kind: `report:${key}` });
  return { jobId: job.id };
}

export async function runReportExport(academyId: string, jobId: string) {
  await tracked(academyId, jobId, async () => {
    const db = tenantDb(academyId);
    const job = await db.backgroundJob.findFirstOrThrow({ where: { id: jobId } });
    const input = job.input as { key: ReportKey; filters: Record<string, string | undefined> };
    const actor = await db.user.findFirstOrThrow({ where: { id: job.createdById! }, include: { studentProfile: { select: { id: true } } } });
    // the export runs with the requester's own scope — never wider
    const ctx = makeCtx(academyId, { id: actor.id, academyId, role: actor.role, branchId: actor.branchId, supervisesAll: actor.supervisesAll, studentId: actor.studentProfile?.id ?? null, nameAr: '', nameEn: '', locale: actor.locale } as never);
    const f: ReportFilters = { ...input.filters, from: input.filters.from ? new Date(input.filters.from) : undefined, to: input.filters.to ? new Date(input.filters.to) : undefined };
    const res = await runReport(ctx as UserCtx, input.key, f);
    const buf = await buildWorkbook([
      { name: input.key.slice(0, 30), columns: res.columns.map((c) => ({ header: c, key: c, width: 18 })), rows: res.rows, rtl: actor.locale !== 'en' },
      { name: 'summary', columns: [{ header: 'metric', key: 'k', width: 24 }, { header: 'value', key: 'v', width: 18 }], rows: Object.entries(res.summary).map(([k, v]) => ({ k, v })) },
    ]);
    const key = makeKey(academyId, 'exports', 'xlsx');
    await putTenantObject(academyId, key, buf, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    if (res.rows.length > LARGE_EXPORT_ROWS) await securityAlert('largeExport', academyId, { userId: actor.id, kind: `report:${input.key}`, rows: res.rows.length });
    return { key, filename: `${input.key}-${new Date().toISOString().slice(0, 10)}.xlsx`, rows: res.rows.length };
  });
}

handlers['report.export'] = async (p) => runReportExport(p.academyId, String(p.jobId));
