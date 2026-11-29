import { getTranslations } from 'next-intl/server';
import { AlertTriangle, Award, BadgePercent, CalendarClock, CheckSquare, Database, GraduationCap, HardDrive, Inbox, KeyRound, Percent, TrendingUp, Users, Wallet } from 'lucide-react';
import type { UserCtx } from '@/server/ctx';
import { scopeWhere } from '@/server/auth/scope';
import { dashboardStats } from '@/server/services/stats';
import { band } from '@/server/services/kpi-calc';
import { pendingContent } from '@/server/services/content';
import { pendingBatches } from '@/server/services/grades';
import { pendingFinalProjects } from '@/server/services/final-projects';
import { getSettings } from '@/server/settings';
import { Card, CardHeader, PageHeader } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { StatCard } from '@/components/ui/stat-card';
import { EmptyState } from '@/components/ui/empty-state';
import { A } from '@/components/ui/a';
import { formatMoney, formatTime } from '@/lib/format';
import { ChartCard } from './charts';
import { AnnouncementFeed } from './pages';

const BAND_TONE = { excellent: 'success', good: 'primary', improve: 'warning', risk: 'danger' } as const;

async function leaderboard(ctx: UserCtx) {
  const cycle = await ctx.db.kpiCycle.findFirst({ where: { status: 'PUBLISHED' }, orderBy: { endDate: 'desc' } });
  if (!cycle) return null;
  const rows = await ctx.db.kpiResult.findMany({ where: { AND: [scopeWhere(ctx.user, 'kpis', 'kpiResult'), { cycleId: cycle.id }] }, include: { instructor: { select: { instructorProfile: { select: { nameAr: true, nameEn: true } } } } }, orderBy: { totalScore: 'desc' }, take: 500 });
  return { cycle, top: rows.slice(0, 5), bottom: rows.length > 5 ? rows.slice(-5).reverse() : [] };
}

/** Manager dashboard (docs/06): materialized stats (D54) + live leaderboard/pending lists (bounded). */
export async function ManagerDashboard({ ctx, locale, base }: { ctx: UserCtx; locale: string; base: string }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const s = await getSettings(ctx.db, ctx.academyId);
  const cur = s['academy.currency'];
  const [stats, lb] = await Promise.all([dashboardStats(ctx), leaderboard(ctx)]);
  const m = stats?.metrics;
  // branch comparison from the materialized per-branch rows of the same day (D54) — no live aggregation
  const branchRows = stats ? await ctx.db.dailyStat.findMany({ where: { day: stats.day, branchKey: { not: 'ALL' } }, take: 100 }) : [];
  const branchNames = await ctx.db.branch.findMany({ where: { id: { in: branchRows.map((b) => b.branchKey) } }, select: { id: true, nameAr: true, nameEn: true }, take: 100 });
  const branches = { rows: branchRows.map((b) => { const bm = b.metrics as unknown as { occupancyPct: number | null; attendancePct30: number | null }; const n = branchNames.find((x) => x.id === b.branchKey); return { branch: n?.nameAr ?? '', branchEn: n?.nameEn ?? '', occupancy: bm.occupancyPct, attendance: bm.attendancePct30 }; }) };
  const money = (n: number) => formatMoney(n, locale, cur);
  const LbList = ({ rows }: { rows: NonNullable<typeof lb>['top'] }) => (
    <ol className="flex flex-col">{rows.map((r) => { const b = band(r.totalScore); return <li key={r.id} className="flex items-center gap-2 py-1.5 text-small"><span className="flex-1">{ar ? r.instructor.instructorProfile?.nameAr : r.instructor.instructorProfile?.nameEn}</span><span className="num font-semibold">{Math.round(r.totalScore)}</span>{b ? <Chip tone={BAND_TONE[b]}>{t(`comp.kpi.bands.${b}`)}</Chip> : null}</li>; })}</ol>
  );
  return (
    <>
      <PageHeader title={t('nav.dashboard')} description={stats ? t('comp.dash.updated', { time: formatTime(stats.computedAt, locale, s['academy.timezone']) }) : undefined} />
      {m ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 mb-4">
          <StatCard icon={Wallet} label={t('comp.dash.collected')} value={money(m.collectedMonth)} foot={t('comp.dash.ofExpected', { expected: money(m.expectedMonth) })} href={`${base}/reports/revenue`} />
          <StatCard icon={AlertTriangle} tint="danger" label={t('comp.dash.overdue')} value={money(m.overdueAmount)} foot={t('comp.dash.overdueCount', { count: m.overdueCount })} href={`${base}/reports/overdue`} />
          <StatCard icon={GraduationCap} tint="success" label={t('comp.dash.active')} value={String(m.activeStudents)} href={`${base}/students`} />
          <StatCard icon={Inbox} tint="online" label={t('comp.dash.newRegs')} value={String(m.newRegistrations30)} href={`${base}/reports/funnel`} />
          <StatCard icon={Percent} tint="warning" label={t('comp.dash.occupancy')} value={m.occupancyPct != null ? `${m.occupancyPct}%` : '—'} href={`${base}/reports/occupancy`} />
          <StatCard icon={CalendarClock} label={t('comp.dash.attendance')} value={m.attendancePct30 != null ? `${m.attendancePct30}%` : '—'} href={`${base}/reports/attendance`} />
        </div>
      ) : null}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 mb-4">
        {m?.revenue12 ? <Card><CardHeader title={t('comp.dash.revenueTrend')} /><ChartCard type="line" data={m.revenue12.map((r) => ({ ...r, collected: r.collected / 100, expected: r.expected / 100 }))} x="month" series={['collected', 'expected']} labels={{ collected: t('comp.rep.col.collected'), expected: t('comp.rep.col.expected') }} rtl={ar} /></Card> : null}
        {branches?.rows.length ? <Card><CardHeader title={t('comp.dash.branchCompare')} /><ChartCard type="bar" data={branches.rows.map((r) => ({ ...r, branch: ar ? r.branch : r.branchEn }))} x="branch" series={['occupancy', 'attendance']} labels={{ occupancy: t('comp.rep.col.occupancy'), attendance: t('comp.rep.col.attendance') }} rtl={ar} /></Card> : null}
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader title={t('comp.dash.lowOcc')} />
          {m?.lowOccupancy?.length ? (
            <ul className="flex flex-col">{m.lowOccupancy.map((g) => <li key={g.code} className="flex items-center justify-between py-1.5 text-small"><bdi dir="ltr">{g.code}</bdi><span className={`num font-semibold ${g.pct < 50 ? 'text-danger' : ''}`}>{g.enrolled}/{g.capacity} · {g.pct}%</span></li>)}</ul>
          ) : <EmptyState title={t('comp.rep.empty')} />}
        </Card>
        <Card>
          <CardHeader title={t('comp.dash.leaderboard')} sub={lb?.cycle.name} />
          {lb ? (<><b className="text-caption text-muted">{t('comp.dash.top')}</b><LbList rows={lb.top} />{lb.bottom.length ? <><b className="text-caption text-muted mt-2 block">{t('comp.dash.bottom')}</b><LbList rows={lb.bottom} /></> : null}</>) : <EmptyState title={t('comp.kpi.noCycles')} />}
        </Card>
        <Card>
          <CardHeader title={t('comp.dash.pending')} />
          <ul className="flex flex-col gap-2">
            <li><A href={`${base}/certificates?s=NOMINATED`} className="flex items-center gap-2 hover:text-primary-600"><Award className="size-4 text-accent-500" /><span className="flex-1">{t('comp.dash.pendingCerts')}</span><b className="num">{m?.pendingCertificates ?? 0}</b></A></li>
            <li><A href={`${base}/payments`} className="flex items-center gap-2 hover:text-primary-600"><BadgePercent className="size-4 text-warning" /><span className="flex-1">{t('comp.dash.pendingDiscounts')}</span><b className="num">{m?.pendingDiscounts ?? 0}</b></A></li>
          </ul>
        </Card>
      </div>
      <div className="mt-4"><AnnouncementFeed ctx={ctx} locale={locale} /></div>
    </>
  );
}

/** Head of instructors dashboard (docs/06): approvals with oldest age, supervised instructors with KPI & alerts. */
export async function HeadDashboard({ ctx, locale, base }: { ctx: UserCtx; locale: string; base: string }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const now = Date.now();
  const [content, batches, fps, lb] = await Promise.all([pendingContent(ctx), pendingBatches(ctx), pendingFinalProjects(ctx), leaderboard(ctx)]);
  const age = (d: Date | null | undefined) => (d ? Math.floor((now - d.getTime()) / 86400_000) : 0);
  const oldest = (ds: (Date | null | undefined)[]) => Math.max(0, ...ds.map(age));
  const instructors = await ctx.db.user.findMany({ where: { AND: [scopeWhere(ctx.user, 'kpis', 'instructor'), { role: 'INSTRUCTOR', isActive: true }] }, select: { id: true, instructorProfile: { select: { nameAr: true, nameEn: true } } }, take: 200 }).catch(() => []);
  const ids = instructors.map((i) => i.id);
  const since = new Date(now - 14 * 86400_000);
  const [lateSubs, missed, lowGroups] = await Promise.all([
    ctx.db.submission.groupBy({ by: ['assignmentId'], where: { gradedAt: null, submittedAt: { lt: new Date(now - 72 * 3600_000) }, assignment: { group: { instructorId: { in: ids } } } }, _count: { _all: true } }),
    ctx.db.session.findMany({ where: { instructorId: { in: ids }, status: 'SCHEDULED', endAt: { gte: since, lt: new Date(now - 3600_000) } }, select: { instructorId: true }, take: 500 }),
    ctx.db.enrollment.findMany({ where: { absenceExceeded: true, status: 'ACTIVE', group: { instructorId: { in: ids } } }, select: { group: { select: { instructorId: true } } }, take: 500 }),
  ]);
  const lateBy = await ctx.db.assignment.findMany({ where: { id: { in: lateSubs.map((l) => l.assignmentId) } }, select: { id: true, group: { select: { instructorId: true } } }, take: 500 });
  const alertsOf = (iid: string) => ({
    late: lateSubs.filter((l) => lateBy.find((a) => a.id === l.assignmentId)?.group.instructorId === iid).reduce((s, l) => s + l._count._all, 0),
    missed: missed.filter((m) => m.instructorId === iid).length,
    lowAtt: lowGroups.filter((g) => g.group.instructorId === iid).length,
  });
  const kpiOf = (iid: string) => lb ? [...lb.top, ...lb.bottom].find((r) => r.instructorId === iid) : undefined;
  return (
    <>
      <PageHeader title={t('nav.dashboard')} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 mb-4">
        <StatCard icon={CheckSquare} label={t('acad.appr.content')} value={String(content.length)} foot={content.length ? t('comp.dash.oldest', { days: oldest(content.map((c) => c.submittedAt)) }) : undefined} href={`${base}/approvals`} />
        <StatCard icon={TrendingUp} tint="warning" label={t('acad.appr.grades')} value={String(batches.length)} foot={batches.length ? t('comp.dash.oldest', { days: oldest(batches.map((b) => b.submittedAt)) }) : undefined} href={`${base}/approvals`} />
        <StatCard icon={Award} tint="success" label={t('acad.appr.fp')} value={String(fps.length)} foot={fps.length ? t('comp.dash.oldest', { days: oldest(fps.map((f) => f.evaluations[0]?.submittedAt)) }) : undefined} href={`${base}/approvals`} />
      </div>
      <Card>
        <CardHeader title={t('comp.dash.supervised')} sub={lb?.cycle.name} />
        {instructors.length === 0 ? <EmptyState title={t('comp.dash.noAlerts')} /> : (
          <div tabIndex={0} className="overflow-x-auto -mx-5 px-5 focus-visible:outline-2 focus-visible:outline-primary-500">
            <table className="w-full text-small min-w-[560px]">
              <thead><tr className="text-muted border-b border-border"><th className="text-start font-medium py-2 pe-3">{t('comp.kpi.instructor')}</th><th className="text-start font-medium py-2 pe-3">{t('comp.kpi.total')}</th><th className="text-start font-medium py-2 pe-3">{t('comp.dash.lateGrading')}</th><th className="text-start font-medium py-2 pe-3">{t('comp.dash.missed')}</th><th className="text-start font-medium py-2">{t('comp.dash.lowAtt')}</th></tr></thead>
              <tbody>{instructors.map((i) => { const a = alertsOf(i.id); const k = kpiOf(i.id); const b = k ? band(k.totalScore) : null; return (
                <tr key={i.id} className="border-b border-border last:border-0">
                  <td className="py-2 pe-3 font-medium">{ar ? i.instructorProfile?.nameAr : i.instructorProfile?.nameEn}</td>
                  <td className="py-2 pe-3">{k ? <><span className="num font-semibold me-2">{Math.round(k.totalScore)}</span>{b ? <Chip tone={BAND_TONE[b]}>{t(`comp.kpi.bands.${b}`)}</Chip> : null}</> : '—'}</td>
                  <td className={`py-2 pe-3 num ${a.late ? 'text-danger font-semibold' : 'text-muted'}`}>{a.late}</td>
                  <td className={`py-2 pe-3 num ${a.missed ? 'text-danger font-semibold' : 'text-muted'}`}>{a.missed}</td>
                  <td className={`py-2 num ${a.lowAtt ? 'text-warning font-semibold' : 'text-muted'}`}>{a.lowAtt}</td>
                </tr>); })}</tbody>
            </table>
          </div>
        )}
      </Card>
      <div className="mt-4"><AnnouncementFeed ctx={ctx} locale={locale} /></div>
    </>
  );
}

/** Admin dashboard (docs/06): system health — users by role, active sessions, recent audit, storage, jobs. */
export async function AdminDashboard({ ctx, locale, base }: { ctx: UserCtx; locale: string; base: string }) {
  const t = await getTranslations();
  const s = await getSettings(ctx.db, ctx.academyId);
  const day = new Date(Date.now() - 86400_000);
  const [byRole, sessions, audits, storage, jobs, failed] = await Promise.all([
    ctx.db.user.groupBy({ by: ['role'], where: { isActive: true, deletedAt: null }, _count: { _all: true } }),
    ctx.db.authSession.count({ where: { lastSeenAt: { gte: new Date(Date.now() - 30 * 60_000) } } }),
    ctx.db.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 8, select: { id: true, action: true, createdAt: true, actorRole: true, entityType: true } }),
    ctx.db.storedObject.aggregate({ _sum: { size: true } }),
    ctx.db.backgroundJob.count({ where: { createdAt: { gte: day } } }),
    ctx.db.backgroundJob.count({ where: { createdAt: { gte: day }, status: 'FAILED' } }),
  ]);
  const mb = Math.round(((storage._sum.size ?? 0) / 1024 / 1024) * 10) / 10;
  return (
    <>
      <PageHeader title={t('nav.dashboard')} description={t('comp.dash.system')} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 mb-4">
        <StatCard icon={Users} label={t('comp.dash.usersByRole')} value={String(byRole.reduce((a, r) => a + r._count._all, 0))} href={`${base}/users`} />
        <StatCard icon={KeyRound} tint="online" label={t('comp.dash.activeSessions')} value={String(sessions)} />
        <StatCard icon={HardDrive} tint="warning" label={t('comp.dash.storage')} value={`${mb} MB`} />
        <StatCard icon={Database} tint={failed ? 'danger' : 'success'} label={t('comp.dash.jobs')} value={String(jobs)} foot={failed ? t('comp.dash.failedJobs', { count: failed }) : undefined} />
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader title={t('comp.dash.usersByRole')} />
          <ul className="flex flex-col">{byRole.sort((a, b) => b._count._all - a._count._all).map((r) => <li key={r.role} className="flex justify-between py-1.5 text-small"><span>{t(`roles.${r.role}`)}</span><b className="num">{r._count._all}</b></li>)}</ul>
        </Card>
        <Card>
          <CardHeader title={t('comp.dash.recentAudit')} action={<A href={`${base}/audit`} className="text-primary-600 text-small">{t('nav.audit')}</A>} />
          <ul className="flex flex-col">{audits.map((a) => <li key={a.id} className="flex justify-between gap-2 py-1.5 text-small"><span className="truncate"><bdi dir="ltr">{a.action}</bdi></span><span className="text-caption text-muted shrink-0">{formatTime(a.createdAt, locale, s['academy.timezone'])}</span></li>)}</ul>
        </Card>
        <Card>
          <CardHeader title={t('comp.dash.lastBackup')} />
          <p className="text-small text-muted">{t('comp.dash.backupNote')}</p>
        </Card>
      </div>
      <div className="mt-4"><AnnouncementFeed ctx={ctx} locale={locale} /></div>
    </>
  );
}
