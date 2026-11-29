import { getTranslations } from 'next-intl/server';
import { AlertTriangle, CalendarClock, ClipboardCheck, Inbox, Search, UserPlus, Video, Wallet } from 'lucide-react';
import { Card, CardHeader, PageHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Chip, ModeChip, StatusChip } from '@/components/ui/chip';
import { StatCard } from '@/components/ui/stat-card';
import { EmptyState } from '@/components/ui/empty-state';
import { Progress } from '@/components/ui/progress';
import { A } from '@/components/ui/a';
import { formatDate, formatMoney, formatTime, zonedParts, zonedTimeToUtc } from '@/lib/format';
import { getSettings } from '@/server/settings';
import { scopeWhere } from '@/server/auth/scope';
import { calendar } from '@/server/services/schedule';
import { dailyCash, listOverdue, studentDues } from '@/server/services/payments';
import { enrollmentAttendance } from '@/server/services/attendance';
import type { UserCtx } from '@/server/ctx';

async function todayRange(ctx: UserCtx) {
  const tz = (await getSettings(ctx.db, ctx.academyId))['academy.timezone'];
  const p = zonedParts(new Date(), tz);
  const from = zonedTimeToUtc(p.year, p.month, p.day, '00:00', tz);
  return { tz, from, to: new Date(from.getTime() + 86400_000) };
}

function SessionRow({ s, locale, tz, t, href, primary }: { s: Awaited<ReturnType<typeof calendar>>[number]; locale: string; tz: string; t: Awaited<ReturnType<typeof getTranslations>>; href?: string; primary?: boolean }) {
  const ar = locale === 'ar';
  return (
    <div className="flex flex-wrap items-center gap-3 py-3 border-b border-border last:border-0">
      <div className="w-[62px] text-center bg-surface-2 border border-border rounded-[10px] py-1.5 font-bold leading-[18px] num shrink-0">
        {formatTime(s.startAt, locale, tz)}
        <small className="block font-medium text-muted text-[11px]">{formatTime(s.endAt, locale, tz)}</small>
      </div>
      <div className="flex-1 min-w-40">
        <b className="block font-semibold">{ar ? s.group.level.program.nameAr : s.group.level.program.nameEn} · <bdi dir="ltr">{s.group.code}</bdi></b>
        <span className="text-caption text-muted">{s.group.deliveryMode === 'ONLINE' ? t('sch.online') : `${ar ? s.group.branch.nameAr : s.group.branch.nameEn}${s.room ? ` · ${ar ? s.room.name : (s.room.nameEn ?? s.room.name)}` : ''}`}</span>
      </div>
      <ModeChip mode={s.group.deliveryMode} label={t(`mode.${s.group.deliveryMode}`)} />
      <StatusChip status={s.status} label={t(`status.${s.status}`)} />
      {s.meetingUrl && s.group.deliveryMode !== 'IN_PERSON' && s.status !== 'CANCELLED' ? <Button asChild size="sm" variant="secondary"><a href={s.meetingUrl} target="_blank" rel="noopener noreferrer"><Video />{t('sch.join')}</a></Button> : null}
      {href && s.status !== 'CANCELLED' ? <Button asChild size="sm" variant={primary ? 'primary' : 'secondary'} className={primary ? 'w-full sm:w-auto' : ''}><A href={href}><ClipboardCheck />{t('sch.takeAttendance')}</A></Button> : null}
    </div>
  );
}

/** Receptionist dashboard (docs/06). */
export async function ReceptionDashboard({ ctx, locale }: { ctx: UserCtx; locale: string }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const base = `/${locale}/app/reception`;
  const { tz, from, to } = await todayRange(ctx);
  const [sessions, overdue, cash, newRequests, alerts] = await Promise.all([
    calendar(ctx, { from, to }),
    listOverdue(ctx, { take: 8 }),
    dailyCash(ctx, new Date(), tz),
    ctx.db.registrationRequest.count({ where: { AND: [scopeWhere(ctx.user, 'registration', 'registrationRequest'), { status: 'NEW' }] } }),
    ctx.db.enrollment.findMany({ where: { AND: [scopeWhere(ctx.user, 'attendance', 'enrollment'), { status: 'ACTIVE', OR: [{ absenceExceeded: true }, { absenceWarnedAt: { not: null } }] }] }, include: { student: true, group: { select: { code: true } } }, take: 8 }),
  ]);
  const cashTotal = cash.filter((c) => c.recordedById === ctx.user.id).reduce((a, c) => a + c.total, 0);
  return (
    <>
      <PageHeader title={t('dash.reception.title')} description={formatDate(new Date(), locale, { dateStyle: 'full' }, tz)} />
      <div className="grid gap-3 grid-cols-1 sm:grid-cols-3 mb-4">
        <Button asChild size="lg" className="h-16 text-h3"><A href={`${base}/register`}><UserPlus />{t('nav.newRegistration')}</A></Button>
        <Button asChild size="lg" variant="secondary" className="h-16 text-h3"><A href={`${base}/payments`}><Wallet />{t('pay.record')}</A></Button>
        <Button asChild size="lg" variant="secondary" className="h-16 text-h3"><A href={`${base}/students`}><Search />{t('dash.findStudent')}</A></Button>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 mb-4">
        <StatCard icon={Wallet} label={t('pay.cashToday')} value={formatMoney(cashTotal, locale)} href={`${base}/payments`} />
        <StatCard icon={AlertTriangle} tint="danger" label={t('pay.overdue')} value={String(overdue.length)} href={`${base}/payments`} />
        <StatCard icon={Inbox} tint="online" label={t('dash.newRequests')} value={String(newRequests)} href={`${base}/requests`} />
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader title={t('dash.todaySessions')} action={<A href={`${base}/schedule`}>{t('common.viewAll')}</A>} />
          {sessions.length === 0 ? <EmptyState title={t('dash.noSessionsToday')} /> : sessions.map((s) => <SessionRow key={s.id} s={s} locale={locale} tz={tz} t={t} />)}
        </Card>
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader title={t('pay.overdue')} />
            {overdue.length === 0 ? <p className="text-muted text-small">{t('common.noData')}</p> : overdue.map((i) => (
              <A key={i.id} href={`${base}/students/${i.feePlan.enrollment.student.id}?tab=dues`} className="flex justify-between gap-2 py-1.5 text-small hover:text-primary-600">
                <span className="truncate">{ar ? i.feePlan.enrollment.student.nameAr : i.feePlan.enrollment.student.nameEn}</span>
                <span className="num text-danger">{formatMoney(i.amount - i.paidAmount, locale)}</span>
              </A>
            ))}
          </Card>
          <Card>
            <CardHeader title={t('dash.absenceAlerts')} />
            {alerts.length === 0 ? <p className="text-muted text-small">{t('common.noData')}</p> : alerts.map((e) => (
              <A key={e.id} href={`${base}/students/${e.studentId}?tab=attendance`} className="flex justify-between gap-2 py-1.5 text-small hover:text-primary-600">
                <span className="truncate">{ar ? e.student.nameAr : e.student.nameEn} <bdi dir="ltr" className="text-muted">{e.group.code}</bdi></span>
                <Chip tone={e.absenceExceeded ? 'danger' : 'warning'}>{e.absenceExceeded ? t('att.overLimit') : t('status.ABSENT')}</Chip>
              </A>
            ))}
          </Card>
        </div>
      </div>
    </>
  );
}

/** Instructor "Today" (J-I1). */
export async function InstructorToday({ ctx, locale }: { ctx: UserCtx; locale: string }) {
  const t = await getTranslations();
  const base = `/${locale}/app/instructor`;
  const { tz, from, to } = await todayRange(ctx);
  const [today, upcoming] = await Promise.all([calendar(ctx, { from, to }), calendar(ctx, { from: new Date(), to: new Date(Date.now() + 86400_000) })]);
  const missingLinks = upcoming.filter((s) => s.group.deliveryMode !== 'IN_PERSON' && !s.meetingUrl && s.status !== 'CANCELLED');
  const next = upcoming.find((s) => s.startAt.getTime() > Date.now() && s.status !== 'CANCELLED');
  const mins = next ? Math.max(0, Math.round((next.startAt.getTime() - Date.now()) / 60000)) : 0;
  return (
    <>
      <PageHeader title={t('dash.instructor.title')} description={formatDate(new Date(), locale, { weekday: 'long', day: 'numeric', month: 'long' }, tz)} />
      {next ? (
        <Card className="mb-4 bg-ink-900 border-ink-800 text-white">
          <span className="text-nav-muted text-small">{t('dash.nextSession')}</span>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <b className="text-h2"><bdi dir="ltr">{next.group.code}</bdi> · {formatTime(next.startAt, locale, tz)}</b>
            <span className="text-accent-500 font-bold num">{t('sch.startsIn', { time: `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}` })}</span>
          </div>
        </Card>
      ) : null}
      <Card className="mb-4">
        <CardHeader title={t('dash.todaySessions')} action={<A href={`${base}/schedule`}>{t('nav.mySchedule')}</A>} />
        {today.length === 0 ? <EmptyState title={t('dash.noSessionsToday')} /> : today.map((s) => <SessionRow key={s.id} s={s} locale={locale} tz={tz} t={t} href={`${base}/sessions/${s.id}`} primary />)}
      </Card>
      <Card>
        <CardHeader title={t('dash.needsAction')} />
        {missingLinks.length === 0 ? <p className="text-muted text-small">{t('common.noData')}</p> : missingLinks.map((s) => (
          <A key={s.id} href={`${base}/sessions/${s.id}`} className="flex items-center gap-2 py-2 text-small hover:text-primary-600">
            <AlertTriangle className="size-4 text-warning" />{t('dash.missingLinks')}: <bdi dir="ltr">{s.group.code}</bdi> · {formatTime(s.startAt, locale, tz)}
          </A>
        ))}
      </Card>
    </>
  );
}

/** Student home (J-S1) — Phase 2 part: next session, dues, attendance. */
export async function StudentHome({ ctx, locale }: { ctx: UserCtx; locale: string }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const base = `/${locale}/app/student`;
  const tz = (await getSettings(ctx.db, ctx.academyId))['academy.timezone'];
  const [upcoming, dues, att] = await Promise.all([calendar(ctx, { from: new Date(), to: new Date(Date.now() + 14 * 86400_000) }), studentDues(ctx), enrollmentAttendance(ctx)]);
  const next = upcoming.find((s) => s.status !== 'CANCELLED');
  const nextInst = dues.flatMap((p) => p.installments).filter((i) => i.paidAmount < i.amount).sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())[0];
  return (
    <>
      <PageHeader title={t('dash.student.title', { name: (ar ? ctx.user.nameAr : ctx.user.nameEn).split(' ')[0] })} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <CardHeader title={t('dash.nextSession')} action={next ? <ModeChip mode={next.group.deliveryMode} label={t(`mode.${next.group.deliveryMode}`)} /> : null} />
          {next ? (
            <>
              <b className="block text-h3">{ar ? next.group.level.program.nameAr : next.group.level.program.nameEn} — {next.sessionPlan ? (ar ? next.sessionPlan.titleAr : next.sessionPlan.titleEn) : t('conflicts.session', { index: next.index })}</b>
              <p className="text-small text-muted">{formatDate(next.startAt, locale, { weekday: 'long', day: 'numeric', month: 'short' }, tz)} · {formatTime(next.startAt, locale, tz)} · {next.group.deliveryMode === 'ONLINE' ? t('sch.online') : `${ar ? next.group.branch.nameAr : next.group.branch.nameEn}${next.room ? ` · ${ar ? next.room.name : (next.room.nameEn ?? next.room.name)}` : ''}`}</p>
              <div className="flex gap-2 mt-3">
                {next.meetingUrl && next.group.deliveryMode !== 'IN_PERSON' ? <Button asChild size="sm"><a href={next.meetingUrl} target="_blank" rel="noopener noreferrer"><Video />{t('sch.join')}</a></Button> : null}
                <Button asChild size="sm" variant="secondary"><A href={`${base}/schedule`}>{t('nav.schedule')}</A></Button>
              </div>
            </>
          ) : <p className="text-muted">{t('sch.noSessions')}</p>}
        </Card>
        <Card>
          <CardHeader title={t('dash.nextInstallment')} action={<A href={`${base}/dues`}>{t('nav.dues')}</A>} />
          {nextInst ? (
            <div className="flex items-center gap-3">
              <span className={`size-10 rounded-[11px] grid place-items-center ${nextInst.dueDate < new Date() ? 'bg-danger-bg text-danger' : 'bg-primary-50 text-primary-600'}`}><CalendarClock className="size-5" /></span>
              <div>
                <b className="block num text-h3">{formatMoney(nextInst.amount - nextInst.paidAmount, locale)}</b>
                <span className="text-small text-muted">{t('pay.dueOn', { date: formatDate(nextInst.dueDate, locale) })}</span>
              </div>
              {nextInst.dueDate < new Date() ? <Chip tone="danger">{t('status.OVERDUE')}</Chip> : null}
            </div>
          ) : <p className="text-muted">{t('dash.allPaid')}</p>}
        </Card>
        {att.map((a) => (
          <Card key={a.enrollmentId}>
            <CardHeader title={<bdi dir="ltr">{a.groupCode}</bdi>} sub={t('att.rate')} action={a.exceeded ? <Chip tone="danger">{t('att.overLimit')}</Chip> : a.warning ? <Chip tone="warning">{t('att.absences', { count: a.absences, limit: a.limit })}</Chip> : null} />
            <div className="flex justify-between mb-1"><span className="text-small">{t('att.absences', { count: a.absences, limit: a.limit })}</span><b className="num">{a.rate == null ? '—' : `${Math.round(a.rate * 100)}%`}</b></div>
            <Progress value={(a.rate ?? 0) * 100} tone={a.exceeded ? 'danger' : a.warning ? 'warning' : 'primary'} />
          </Card>
        ))}
      </div>
    </>
  );
}

/** Student dues (J-S7). */
export async function StudentDuesPage({ ctx, locale }: { ctx: UserCtx; locale: string }) {
  const t = await getTranslations();
  const plans = await studentDues(ctx);
  const base = `/${locale}/app/student`;
  return (
    <>
      <PageHeader title={t('nav.dues')} />
      {plans.length === 0 ? <Card><EmptyState title={t('dash.allPaid')} /></Card> : null}
      <div className="flex flex-col gap-4">
        {plans.map((p) => (
          <Card key={p.id}>
            <CardHeader title={<bdi dir="ltr">{p.enrollment.group.code}</bdi>} sub={`${t('pay.paid')} ${formatMoney(p.paid, locale)} · ${t('pay.remaining')} ${formatMoney(p.remaining, locale)}`} />
            <Progress value={p.due ? (p.paid / p.due) * 100 : 0} tone="success" className="mb-3" />
            <ul className="text-small">
              {p.installments.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-2 py-1.5 border-b border-border last:border-0">
                  <span className="flex-1">{t('pay.installment', { n: i.number })} · {t('pay.dueOn', { date: formatDate(i.dueDate, locale) })}</span>
                  <span className="num">{formatMoney(i.amount, locale)}</span>
                  <StatusChip status={i.status} label={t(`status.${i.status}`)} />
                </li>
              ))}
            </ul>
            {p.payments.filter((x) => !x.voidedAt).length ? (
              <div className="flex flex-wrap gap-2 mt-3">
                {p.payments.filter((x) => !x.voidedAt && x.receipt).map((x) => <Button key={x.id} asChild size="sm" variant="secondary"><A href={`${base}/receipts/${x.receipt?.id}`} target="_blank"><bdi dir="ltr">{x.receipt?.number}</bdi></A></Button>)}
              </div>
            ) : null}
          </Card>
        ))}
      </div>
    </>
  );
}
