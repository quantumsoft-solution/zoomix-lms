import { getTranslations } from 'next-intl/server';
import { Card, CardHeader, PageHeader } from '@/components/ui/card';
import { PrivacyPanel } from '@/components/users/privacy-panel';
import { HandoverLink } from '@/components/users/handover-link';
import { Chip, StatusChip } from '@/components/ui/chip';
import { LinkTabs } from '@/components/ui/tabs';
import { Progress } from '@/components/ui/progress';
import { EmptyState } from '@/components/ui/empty-state';
import { Avatar } from '@/components/ui/avatar';
import { A } from '@/components/ui/a';
import { formatDate, formatMoney } from '@/lib/format';
import { can, NotFoundError } from '@/server/auth/permissions';
import { scopeWhere } from '@/server/auth/scope';
import { studentDues } from '@/server/services/payments';
import { enrollmentAttendance } from '@/server/services/attendance';
import { maskTail } from '@/server/security/crypto';
import type { UserCtx } from '@/server/ctx';
import { DiscountDecision, FollowUpForm, RecordPaymentForm, TransferForm, VoidPaymentButton } from '@/components/finance/payment-forms';

/**
 * Student file (docs/06 Receptionist). NO grades tab — receptionists have zero academic access (docs/02 §5).
 */
export async function StudentFile({ ctx, locale, id, base, tab }: { ctx: UserCtx; locale: string; id: string; base: string; tab: string }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const st = await ctx.db.studentProfile.findFirst({
    where: { AND: [scopeWhere(ctx.user, 'users', 'student'), { id }] },
    include: {
      user: { select: { id: true, phone: true, email: true, isActive: true, lastLoginAt: true } },
      homeBranch: { select: { nameAr: true, nameEn: true } },
      enrollments: { include: { group: { include: { level: { include: { program: true } } } } }, orderBy: { enrolledAt: 'desc' }, take: 20 },
      followUps: { orderBy: { createdAt: 'desc' }, take: 50 },
    },
  });
  if (!st) throw new NotFoundError();
  const name = ar ? st.nameAr : st.nameEn;
  const tabs = ['profile', 'enrollments', 'attendance', 'dues', 'notes'].map((k) => ({ key: k, href: `${base}/students/${id}?tab=${k}`, label: t(`file.tabs.${k}`) }));
  const active = tabs.some((x) => x.key === tab) ? tab : 'profile';

  let body: React.ReactNode = null;
  if (active === 'profile') {
    body = (
      <Card>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 text-small">
          <dt className="text-muted">{t('pay.studentCode')}</dt><dd><bdi dir="ltr">{st.studentCode}</bdi></dd>
          <dt className="text-muted">{t('common.phone')}</dt><dd><bdi dir="ltr">{st.user.phone ?? '—'}</bdi></dd>
          <dt className="text-muted">{t('common.email')}</dt><dd><bdi dir="ltr">{st.user.email ?? '—'}</bdi></dd>
          <dt className="text-muted">{t('users.form.homeBranch')}</dt><dd>{ar ? st.homeBranch.nameAr : st.homeBranch.nameEn}</dd>
          <dt className="text-muted">{t('users.form.birthDate')}</dt><dd>{st.birthDate ? formatDate(st.birthDate, locale) : '—'}</dd>
          <dt className="text-muted">{t('users.form.nationalId')}</dt><dd><bdi dir="ltr">{st.nationalIdHash ? maskTail('••••••••••••••', 0, 0) : '—'}</bdi></dd>
          <dt className="text-muted">{t('users.form.guardianName')}</dt><dd>{st.guardianName ?? '—'} {st.guardianPhone ? <bdi dir="ltr">{st.guardianPhone}</bdi> : null}</dd>
          <dt className="text-muted">{t('users.form.source')}</dt><dd>{st.source ? t.has(`users.sources.${st.source}`) ? t(`users.sources.${st.source}`) : st.source : '—'}</dd>
          <dt className="text-muted">{t('privacy.consentLabel')}</dt><dd>{st.consentAt ? `${formatDate(st.consentAt, locale)} · ${t(`privacy.by.${st.consentBy ?? 'SELF'}`)}` : t('privacy.consentOffline')}</dd>
        </dl>
      </Card>
    );
    if (!st.user.lastLoginAt && st.user.isActive && can(ctx.user, 'users', 'create'))
      body = (
        <div className="flex flex-col gap-4">
          {body}
          <Card>
            <CardHeader title={t('users.handover.title')} />
            <HandoverLink userId={st.user.id} phone={st.user.phone} />
          </Card>
        </div>
      );
    if (ctx.user.role === 'ADMIN')
      body = (
        <div className="flex flex-col gap-4">
          {body}
          <Card>
            <CardHeader title={t('privacy.dsr.title')} sub={t('privacy.dsr.sub')} />
            <PrivacyPanel studentProfileId={st.id} studentCode={st.studentCode} anonymized={!!st.anonymizedAt} />
          </Card>
        </div>
      );
  } else if (active === 'enrollments') {
    const canTransfer = can(ctx.user, 'groups', 'assign');
    const others = canTransfer
      ? await ctx.db.group.findMany({ where: { AND: [scopeWhere(ctx.user, 'groups', 'group'), { levelId: { in: st.enrollments.map((e) => e.group.levelId) }, status: { in: ['OPEN', 'RUNNING'] } }] }, select: { id: true, code: true, levelId: true }, take: 50 })
      : [];
    body = st.enrollments.length === 0 ? <Card><EmptyState title={t('file.noEnrollments')} /></Card> : (
      <div className="flex flex-col gap-3">
        {st.enrollments.map((e) => (
          <Card key={e.id} className="flex flex-wrap items-center gap-3">
            <div className="flex-1 min-w-0">
              <bdi dir="ltr" className="font-bold">{e.group.code}</bdi>
              <p className="text-small text-muted">{ar ? e.group.level.program.nameAr : e.group.level.program.nameEn} — {ar ? e.group.level.nameAr : e.group.level.nameEn}</p>
            </div>
            <StatusChip status={e.status} label={t(`status.${e.status}`)} />
            {canTransfer && e.status === 'ACTIVE' ? <TransferForm enrollmentId={e.id} groups={others.filter((g) => g.levelId === e.group.levelId && g.id !== e.groupId)} /> : null}
          </Card>
        ))}
      </div>
    );
  } else if (active === 'attendance') {
    const rows = await enrollmentAttendance(ctx, st.id);
    body = rows.length === 0 ? <Card><EmptyState title={t('file.noEnrollments')} /></Card> : (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {rows.map((r) => (
          <Card key={r.enrollmentId}>
            <CardHeader title={<bdi dir="ltr">{r.groupCode}</bdi>} action={r.exceeded ? <Chip tone="danger">{t('att.overLimit')}</Chip> : r.warning ? <Chip tone="warning">{t('att.absences', { count: r.absences, limit: r.limit })}</Chip> : null} />
            <div className="flex justify-between text-small mb-1"><span>{t('att.rate')}</span><b className="num">{r.rate == null ? '—' : `${Math.round(r.rate * 100)}%`}</b></div>
            <Progress value={(r.rate ?? 0) * 100} tone={r.exceeded ? 'danger' : r.warning ? 'warning' : 'primary'} />
            <p className="text-caption text-muted mt-2">{t('att.absences', { count: r.absences, limit: r.limit })}</p>
          </Card>
        ))}
      </div>
    );
  } else if (active === 'dues') {
    const plans = await studentDues(ctx, st.id);
    const canRecord = can(ctx.user, 'payments', 'record');
    const canApprove = can(ctx.user, 'payments', 'approve') && (ctx.user.role === 'MANAGER' || ctx.user.role === 'ADMIN');
    body = plans.length === 0 ? <Card><EmptyState title={t('pay.noPayments')} /></Card> : (
      <div className="flex flex-col gap-4">
        {plans.map((p) => (
          <Card key={p.id}>
            <CardHeader
              title={<bdi dir="ltr">{p.enrollment.group.code}</bdi>}
              sub={`${t('pay.total')} ${formatMoney(p.due, locale)} · ${t('pay.paid')} ${formatMoney(p.paid, locale)} · ${t('pay.remaining')} ${formatMoney(p.remaining, locale)}`}
              action={p.discountStatus === 'PENDING' ? (canApprove ? <DiscountDecision feePlanId={p.id} /> : <Chip tone="warning">{t('pay.discountPending')}</Chip>) : null}
            />
            <Progress value={p.due ? (p.paid / p.due) * 100 : 0} tone="success" className="mb-3" />
            <ul className="text-small mb-3">
              {p.installments.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-2 py-1.5 border-b border-border last:border-0">
                  <span className="flex-1">{t('pay.installment', { n: i.number })} · {t('pay.dueOn', { date: formatDate(i.dueDate, locale) })}</span>
                  <span className="num">{formatMoney(i.paidAmount, locale)} / {formatMoney(i.amount, locale)}</span>
                  <StatusChip status={i.status} label={t(`status.${i.status}`)} />
                </li>
              ))}
            </ul>
            {canRecord && p.remaining > 0 ? <RecordPaymentForm feePlanId={p.id} remaining={p.remaining} receiptBase={`${base}/receipts`} installments={p.installments.filter((i) => i.paidAmount < i.amount).map((i) => ({ id: i.id, label: t('pay.installment', { n: i.number }) }))} /> : null}
            {p.payments.length ? (
              <>
                <h4 className="text-small font-semibold mt-4 mb-1">{t('pay.receipts')}</h4>
                <ul className="text-small">
                  {p.payments.map((pay) => (
                    <li key={pay.id} className="flex flex-wrap items-center gap-2 py-1.5">
                      {!pay.receipt ? '—' : <A href={`${base}/receipts/${pay.receipt.id}`} className="text-primary-600 font-medium" target="_blank"><bdi dir="ltr">{pay.receipt?.number}</bdi></A>}
                      <span className="text-muted">{formatDate(pay.paidAt, locale)} · {t(`reg.methods.${pay.method}`)}</span>
                      <span className="num ms-auto">{formatMoney(pay.amount, locale)}</span>
                      {pay.voidedAt ? <Chip tone="gray">{t('pay.voidedChip')}</Chip> : can(ctx.user, 'payments', 'update') ? <VoidPaymentButton paymentId={pay.id} /> : null}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </Card>
        ))}
      </div>
    );
  } else {
    body = (
      <Card>
        {can(ctx.user, 'payments', 'update') ? <FollowUpForm studentId={st.id} /> : null}
        <ul className="mt-4">
          {st.followUps.map((n) => <li key={n.id} className="py-2 border-b border-border last:border-0"><p>{n.note}</p><span className="text-caption text-muted">{formatDate(n.createdAt, locale, { dateStyle: 'medium', timeStyle: 'short' })}</span></li>)}
        </ul>
      </Card>
    );
  }

  return (
    <>
      <PageHeader title={<span className="flex items-center gap-3"><Avatar name={name} size={40} />{name}</span>} description={st.studentCode} actions={<A className="text-primary-600 font-medium" href={`${base}/students`}>{t('common.backToList')}</A>} />
      <LinkTabs items={tabs} active={active} />
      {body}
    </>
  );
}
