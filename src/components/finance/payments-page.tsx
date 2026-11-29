import { getTranslations } from 'next-intl/server';
import { MessageCircle, Phone } from 'lucide-react';
import { Card, CardHeader, PageHeader } from '@/components/ui/card';
import { Chip, StatusChip } from '@/components/ui/chip';
import { DataTable } from '@/components/ui/table';
import { EmptyState } from '@/components/ui/empty-state';
import { A } from '@/components/ui/a';
import { formatDate, formatMoney } from '@/lib/format';
import { can } from '@/server/auth/permissions';
import { scopeWhere } from '@/server/auth/scope';
import { getSettings } from '@/server/settings';
import { dailyCash, listOverdue, listPayments } from '@/server/services/payments';
import type { UserCtx } from '@/server/ctx';
import { DiscountDecision } from './payment-forms';

export async function PaymentsPage({ ctx, locale, base, branchId }: { ctx: UserCtx; locale: string; base: string; branchId?: string | null }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const settings = await getSettings(ctx.db, ctx.academyId);
  const tz = settings['academy.timezone'];
  const canApprove = can(ctx.user, 'payments', 'approve') && (ctx.user.role === 'MANAGER' || ctx.user.role === 'ADMIN');
  const [payments, overdue, cash, pending] = await Promise.all([
    listPayments(ctx, { branchId: branchId ?? undefined, take: 30 }),
    listOverdue(ctx, { branchId: branchId ?? undefined, take: 50 }),
    dailyCash(ctx, new Date(), tz),
    canApprove
      ? ctx.db.feePlan.findMany({ where: { AND: [scopeWhere(ctx.user, 'payments', 'feePlan'), { discountStatus: 'PENDING' }] }, include: { enrollment: { include: { student: true, group: { select: { code: true } } } } }, take: 50 })
      : Promise.resolve([]),
  ]);
  const byMethod = cash.reduce<Record<string, number>>((a, c) => ({ ...a, [c.method]: (a[c.method] ?? 0) + c.total }), {});
  const cashTotal = Object.values(byMethod).reduce((a, b) => a + b, 0);
  const days = (d: Date) => Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400_000));
  return (
    <>
      <PageHeader title={t('pay.title')} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3 mb-4">
        <Card>
          <CardHeader title={t('pay.cashToday')} sub={t('pay.byMethod')} />
          <div className="text-kpi font-bold num">{formatMoney(cashTotal, locale)}</div>
          <ul className="mt-2 text-small">
            {Object.entries(byMethod).map(([m, v]) => <li key={m} className="flex justify-between py-0.5"><span>{t(`reg.methods.${m}`)}</span><span className="num">{formatMoney(v, locale)}</span></li>)}
          </ul>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title={t('pay.overdue')} sub={String(overdue.length)} />
          {overdue.length === 0 ? <EmptyState title={t('common.noData')} /> : (
            <ul className="max-h-80 overflow-y-auto">
              {overdue.map((i) => {
                const st = i.feePlan.enrollment.student;
                const phone = st.user.phone ?? '';
                return (
                  <li key={i.id} className="flex flex-wrap items-center gap-2 py-2 border-b border-border last:border-0">
                    <A href={`${base}/students/${st.id}?tab=dues`} className="font-semibold hover:text-primary-600 flex-1 min-w-40">{ar ? st.nameAr : st.nameEn} <bdi dir="ltr" className="text-caption text-muted">{i.feePlan.enrollment.group.code}</bdi></A>
                    <span className="num text-small">{formatMoney(i.amount - i.paidAmount, locale)}</span>
                    <Chip tone="danger">{t('pay.daysOverdue', { days: days(i.dueDate) })}</Chip>
                    {phone ? (
                      <>
                        <a href={`tel:${phone}`} aria-label={t('pay.call')} className="size-8 grid place-items-center rounded-md border border-border text-muted"><Phone className="size-4" /></a>
                        <a href={`https://wa.me/2${phone}`} target="_blank" rel="noopener noreferrer" aria-label={t('pay.whatsapp')} className="size-8 grid place-items-center rounded-md border border-border text-mode-online"><MessageCircle className="size-4" /></a>
                      </>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
      {pending.length ? (
        <Card className="mb-4">
          <CardHeader title={t('pay.pendingDiscounts')} />
          <ul>
            {pending.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-2 border-b border-border last:border-0">
                <span className="flex-1 min-w-40 font-medium">{ar ? p.enrollment.student.nameAr : p.enrollment.student.nameEn} · <bdi dir="ltr">{p.enrollment.group.code}</bdi></span>
                <span className="text-small text-muted">{p.discountType === 'PERCENT' ? `${p.discountValue}%` : formatMoney(p.discountValue, locale)} — {p.discountReason}</span>
                <DiscountDecision feePlanId={p.id} />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <Card>
        <CardHeader title={t('pay.receipts')} />
        <DataTable
          rows={payments.items}
          rowKey={(p) => p.id}
          empty={<EmptyState title={t('pay.noPayments')} />}
          columns={[
            { key: 'n', header: t('pay.receiptNo'), primary: true, cell: (p) => !p.receipt ? '—' : <A href={`${base}/receipts/${p.receipt.id}`} target="_blank" className="font-semibold text-primary-600"><bdi dir="ltr">{p.receipt?.number}</bdi></A> },
            { key: 's', header: t('common.name'), cell: (p) => (ar ? p.feePlan.enrollment.student.nameAr : p.feePlan.enrollment.student.nameEn) },
            { key: 'g', header: t('groups.col.group'), hideOnMobile: true, cell: (p) => <bdi dir="ltr">{p.feePlan.enrollment.group.code}</bdi> },
            { key: 'a', header: t('reg.amount'), align: 'end', cell: (p) => <span className="num">{formatMoney(p.amount, locale)}</span> },
            { key: 'm', header: t('reg.method'), cell: (p) => t(`reg.methods.${p.method}`) },
            { key: 'd', header: t('common.date'), hideOnMobile: true, cell: (p) => formatDate(p.paidAt, locale, { dateStyle: 'medium', timeStyle: 'short' }, tz) },
            { key: 'v', header: t('common.status'), cell: (p) => (p.voidedAt ? <Chip tone="gray">{t('pay.voidedChip')}</Chip> : <StatusChip status="PAID" label={t('status.PAID')} />) },
          ]}
        />
      </Card>
    </>
  );
}
