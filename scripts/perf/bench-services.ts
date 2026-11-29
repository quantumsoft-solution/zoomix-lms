/** Phase 5 perf diagnostics: time the heavy service calls against zoomix_perf (no HTTP, no render). */
import { rootPrisma, tenantDb } from '../../src/server/db/prisma';
import { makeCtx } from '../../src/server/ctx';
import { REPORTS, runReport, type ReportKey } from '../../src/server/services/reports';
import { calendar } from '../../src/server/services/schedule';
import { dailyCash, listOverdue, listPayments } from '../../src/server/services/payments';

const db = new URL(process.env.DATABASE_URL ?? 'x://x/none').pathname;
if (!db.endsWith('_perf')) throw new Error('bench only against *_perf');

async function time<T>(label: string, fn: () => Promise<T>) {
  const ts: number[] = [];
  let out: T | undefined;
  for (let i = 0; i < 4; i++) {
    const t0 = performance.now();
    out = await fn();
    ts.push(performance.now() - t0);
  }
  ts.sort((a, b) => a - b);
  console.log(`${label.padEnd(34)} min=${ts[0].toFixed(0)}ms max=${ts[3].toFixed(0)}ms`);
  return out;
}

async function main() {
  const a = await rootPrisma.academy.findUniqueOrThrow({ where: { slug: 'zoomix' } });
  const u = await tenantDb(a.id).user.findFirstOrThrow({ where: { email: 'admin@zoomix.academy' } });
  const ctx = makeCtx(a.id, { id: u.id, academyId: a.id, role: u.role, branchId: u.branchId, supervisesAll: false, nameAr: '', nameEn: '', locale: 'ar' }, {});
  for (const k of Object.keys(REPORTS) as ReportKey[]) if (REPORTS[k].roles.includes('ADMIN')) await time(`report ${k}`, () => runReport(ctx, k, {}).catch((e) => e.message));
  const h = await tenantDb(a.id).user.findFirstOrThrow({ where: { email: 'head@zoomix.academy' } });
  const hctx = makeCtx(a.id, { id: h.id, academyId: a.id, role: h.role, branchId: h.branchId, supervisesAll: h.supervisesAll, nameAr: '', nameEn: '', locale: 'ar' }, {});
  await time('HEAD report attendance', () => runReport(hctx, 'attendance', {}));
  await time('HEAD report academic', () => runReport(hctx, 'academic', {}));
  const r = await tenantDb(a.id).user.findFirstOrThrow({ where: { email: 'reception.nc@zoomix.academy' } });
  const rctx = makeCtx(a.id, { id: r.id, academyId: a.id, role: r.role, branchId: r.branchId, supervisesAll: false, nameAr: '', nameEn: '', locale: 'ar' }, {});
  await time('REC listPayments', () => listPayments(rctx, { take: 30 }));
  await time('REC listOverdue', () => listOverdue(rctx, { take: 50 }));
  await time('REC dailyCash', () => dailyCash(rctx, new Date(), 'Africa/Cairo'));
  const from = new Date(); const to = new Date(Date.now() + 7 * 86400_000);
  const rows = await time('calendar week', () => calendar(ctx, { from, to }));
  console.log('  sessions:', (rows as unknown[]).length);
  await time('listPayments', () => listPayments(ctx, {}));
  await time('listOverdue', () => listOverdue(ctx, { take: 50 }));
  await time('dailyCash', () => dailyCash(ctx, new Date(), 'Africa/Cairo'));
  await time('pending discounts', () => ctx.db.feePlan.findMany({ where: { discountStatus: 'PENDING' }, include: { enrollment: { include: { student: true, group: { select: { code: true } } } } }, take: 50 }));
}
main().finally(() => rootPrisma.$disconnect());
