import { getTranslations } from 'next-intl/server';
import { amountInArabicWords, formatDate, formatMoney } from '@/lib/format';
import type { getReceipt } from '@/server/services/payments';
import { PrintButton } from './print-button';

type R = Awaited<ReturnType<typeof getReceipt>>;

/** A5 receipt (docs/07 §8). Bilingual; Arabic amount in words; VOID watermark. */
export async function ReceiptView({ data, locale, academyName, footer, tz }: { data: R; locale: string; academyName: string; footer: string; tz: string }) {
  const t = await getTranslations();
  const { receipt: r, cashier, remaining } = data;
  const p = r.payment;
  const e = p.feePlan.enrollment;
  const ar = locale === 'ar';
  const rows: [string, React.ReactNode][] = [
    [t('pay.receiptNo'), <bdi key="n" dir="ltr" className="font-bold">{r.number}</bdi>],
    [t('common.date'), formatDate(p.paidAt, locale, { dateStyle: 'medium', timeStyle: 'short' }, tz)],
    [t('common.name'), ar ? e.student.nameAr : e.student.nameEn],
    [t('pay.studentCode'), <bdi key="c" dir="ltr">{e.student.studentCode}</bdi>],
    [t('reg.program'), `${ar ? e.group.level.program.nameAr : e.group.level.program.nameEn} — ${ar ? e.group.level.nameAr : e.group.level.nameEn}`],
    [t('groups.col.group'), <bdi key="g" dir="ltr">{e.group.code}</bdi>],
    [t('reg.method'), t(`reg.methods.${p.method}`)],
    ...(p.reference ? ([[t('reg.reference'), <bdi key="r" dir="ltr">{p.reference}</bdi>]] as [string, React.ReactNode][]) : []),
    [t('pay.remaining'), <span key="rem" className="num">{formatMoney(remaining, locale)}</span>],
    [t('pay.cashier'), cashier ? (ar ? cashier.nameAr : cashier.nameEn) : '—'],
  ];
  return (
    <div className="receipt-sheet relative mx-auto bg-white text-[#14172B] border border-border rounded-lg p-6 w-full max-w-[148mm] min-h-[200mm] overflow-hidden print:border-0 print:rounded-none print:p-[10mm]">
      {p.voidedAt ? <div aria-hidden className="absolute inset-0 grid place-items-center pointer-events-none"><span className="text-[96px] font-bold text-danger/15 -rotate-30">{t('pay.voidedChip')}</span></div> : null}
      <header className="flex items-center gap-3 border-b-2 border-primary-700 pb-3 mb-4">
        <div className="size-11 rounded-[11px] grid place-items-center text-accent-500 font-bold text-xl bg-[linear-gradient(135deg,var(--primary-500),var(--primary-700))]">{'Z'}</div>
        <div className="flex-1">
          <b className="block text-h3">{academyName}</b>
          <span className="text-caption text-muted">{ar ? p.branch.nameAr : p.branch.nameEn}{p.branch.phone ? <> · <bdi dir="ltr">{p.branch.phone}</bdi></> : null}</span>
        </div>
        <b className="text-h2 text-primary-700">{t('pay.receipt')}</b>
      </header>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-small">
        {rows.map(([k, v]) => (
          <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>
        ))}
      </dl>
      <div className="mt-5 bg-primary-50 rounded-[12px] p-4 text-center">
        <div className="text-caption text-muted">{t('reg.amount')}</div>
        <div className="text-kpi font-bold num text-primary-700">{formatMoney(p.amount, locale)}</div>
        <div className="text-small mt-1" dir="rtl">{amountInArabicWords(Math.floor(p.amount / 100))}</div>
      </div>
      <footer className="mt-6 pt-3 border-t border-border text-caption text-muted text-center">{footer}</footer>
      <div className="no-print flex justify-center mt-6"><PrintButton label={t('pay.print')} /></div>
    </div>
  );
}
