/**
 * Materialized dashboard stats (docs/13): one DailyStat row per academy × day × branch ('ALL' = academy-wide).
 * Dashboards read these rows; they never aggregate raw tables per request. Refreshed by the `academy.daily`
 * job and lazily when the latest row is older than STALE_MS. OWNS: DailyStat.
 */
import type { Prisma } from '@prisma/client';
import type { UserCtx } from '../ctx';
import type { Tx } from '../db/prisma';
import { tenantTx } from '../db/prisma';
import { handlers } from '../jobs/handlers';
import { enqueue } from '../jobs/enqueue';
import { getSettings } from '../settings';
import { attendanceRateFromCounts } from './attendance';
import { refreshEligibilityTx } from './certificates';
import { autoRoundsTx } from './surveys';
import { retentionSweepTx } from './privacy';
import { deleteTenantObject } from '../storage/storage';

export const OWNS = ['dailyStat'] as const;
const STALE_MS = 6 * 3600_000;

export interface Metrics {
  activeStudents: number;
  newRegistrations30: number;
  collectedMonth: number;
  expectedMonth: number;
  overdueAmount: number;
  overdueCount: number;
  occupancyPct: number | null;
  attendancePct30: number | null;
  pendingCertificates: number;
  pendingDiscounts: number;
  revenue12?: { month: string; collected: number; expected: number }[];
  lowOccupancy?: { code: string; enrolled: number; capacity: number; pct: number }[];
}

const dayUtc = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

async function metricsFor(tx: Tx, academyId: string, branchId: string | null): Promise<Metrics> {
  const settings = await getSettings(tx as never, academyId);
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const monthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const d30 = new Date(now.getTime() - 30 * 86400_000);
  const gB = branchId ? { branchId } : {};
  const enrB = branchId ? { group: { branchId } } : {};
  const planB = branchId ? { feePlan: { enrollment: { group: { branchId } } } } : {};
  const [active, regs, collected, expected, overdue, groups, marks, certs, discounts] = await Promise.all([
    tx.enrollment.count({ where: { status: 'ACTIVE', ...enrB } }),
    tx.registrationRequest.count({ where: { createdAt: { gte: d30 }, ...(branchId ? { preferredBranchId: branchId } : {}) } }),
    tx.payment.aggregate({ where: { voidedAt: null, paidAt: { gte: monthStart, lt: monthEnd }, ...gB }, _sum: { amount: true } }),
    tx.installment.aggregate({ where: { dueDate: { gte: monthStart, lt: monthEnd }, ...planB }, _sum: { amount: true } }),
    tx.installment.findMany({ where: { dueDate: { lt: now }, status: { in: ['OVERDUE', 'PARTIAL', 'PENDING'] }, ...planB }, select: { amount: true, paidAmount: true }, take: 50000 }),
    tx.group.findMany({ where: { status: { in: ['OPEN', 'RUNNING'] }, deletedAt: null, ...gB }, select: { code: true, capacity: true, _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } } }, take: 2000 }),
    tx.attendance.groupBy({ by: ['status'], where: { session: { startAt: { gte: d30 }, group: gB } }, _count: { _all: true } }),
    tx.certificate.count({ where: { status: 'NOMINATED', enrollment: enrB } }),
    tx.feePlan.count({ where: { discountStatus: 'PENDING', enrollment: enrB } }),
  ]);
  const open = overdue.filter((i) => i.amount > i.paidAmount);
  const cap = groups.reduce((s, g) => s + g.capacity, 0);
  const enrolled = groups.reduce((s, g) => s + g._count.enrollments, 0);
  const rate = attendanceRateFromCounts(marks.map((x) => ({ status: x.status, n: x._count._all })), settings['attendance.excusedCountsAsPresent']);
  const m: Metrics = {
    activeStudents: active,
    newRegistrations30: regs,
    collectedMonth: collected._sum.amount ?? 0,
    expectedMonth: expected._sum.amount ?? 0,
    overdueAmount: open.reduce((s, i) => s + i.amount - i.paidAmount, 0),
    overdueCount: open.length,
    occupancyPct: cap ? Math.round((enrolled / cap) * 1000) / 10 : null,
    attendancePct30: rate === null ? null : Math.round(rate * 1000) / 10,
    pendingCertificates: certs,
    pendingDiscounts: discounts,
    lowOccupancy: groups.map((g) => ({ code: g.code, enrolled: g._count.enrollments, capacity: g.capacity, pct: g.capacity ? Math.round((g._count.enrollments / g.capacity) * 100) : 0 })).sort((a, b) => a.pct - b.pct).slice(0, 8),
  };
  if (!branchId) {
    const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
    const [pays, insts] = await Promise.all([
      tx.payment.findMany({ where: { voidedAt: null, paidAt: { gte: from } }, select: { amount: true, paidAt: true }, take: 200000 }),
      tx.installment.findMany({ where: { dueDate: { gte: from, lt: monthEnd } }, select: { amount: true, dueDate: true }, take: 200000 }),
    ]);
    m.revenue12 = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + i, 1));
      const k = d.toISOString().slice(0, 7);
      return { month: k, collected: pays.filter((p) => p.paidAt.toISOString().startsWith(k)).reduce((s, p) => s + p.amount, 0), expected: insts.filter((x) => x.dueDate.toISOString().startsWith(k)).reduce((s, x) => s + x.amount, 0) };
    });
  }
  return m;
}

export async function computeDailyStatsTx(tx: Tx, academyId: string) {
  const day = dayUtc();
  const branches = await tx.branch.findMany({ where: { isActive: true }, select: { id: true }, take: 100 });
  for (const key of ['ALL', ...branches.map((b) => b.id)]) {
    const metrics = (await metricsFor(tx, academyId, key === 'ALL' ? null : key)) as unknown as Prisma.InputJsonValue;
    await tx.dailyStat.upsert({ where: { academyId_day_branchKey: { academyId, day, branchKey: key } }, update: { metrics, computedAt: new Date() }, create: { day, branchKey: key, metrics } });
  }
}

/** Read the latest stats (refresh lazily if stale). Callers must already be authorized for the dashboard. */
export async function dashboardStats(ctx: UserCtx, branchKey = 'ALL') {
  let row = await ctx.db.dailyStat.findFirst({ where: { branchKey }, orderBy: { day: 'desc' } });
  if (!row) {
    // first view ever: compute inline once
    await ctx.tx((tx) => computeDailyStatsTx(tx, ctx.academyId), { timeout: 60_000 });
    row = await ctx.db.dailyStat.findFirst({ where: { branchKey }, orderBy: { day: 'desc' } });
  } else if (Date.now() - row.computedAt.getTime() > STALE_MS) {
    // stale-while-revalidate: serve the last snapshot, refresh in the background (one job per academy per hour)
    const hour = new Date().toISOString().slice(0, 13);
    await enqueue('academy.daily', { academyId: ctx.academyId }, { singletonKey: `${ctx.academyId}:stats:${hour}` }).catch(() => {});
  }
  return row ? { metrics: row.metrics as unknown as Metrics, computedAt: row.computedAt, day: row.day } : null;
}

/** Daily academy job: stats + certificate eligibility + automatic survey rounds + retention. Idempotent. */
handlers['academy.daily'] = async ({ academyId }) => {
  const keys = await tenantTx(academyId, async (tx) => {
    await refreshEligibilityTx(tx, academyId);
    await autoRoundsTx(tx);
    await computeDailyStatsTx(tx, academyId);
    return (await retentionSweepTx(tx)).keys; // PDPL retention (docs/12 §4.5)
  }, { timeout: 280_000 });
  for (const k of keys) await deleteTenantObject(academyId, k).catch(() => 0);
};
