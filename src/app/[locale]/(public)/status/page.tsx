import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CheckCircle2, AlertTriangle, Wrench } from 'lucide-react';
import { requireTenant } from '@/server/tenancy/context';
import { readiness } from '@/server/observability/health';
import { upcomingWindows } from '@/server/platform/maintenance';
import { Card, CardHeader } from '@/components/ui/card';
import { A } from '@/components/ui/a';
import { formatDate } from '@/lib/format';
import { BrandLogo } from '@/components/brand/logo';

export const dynamic = 'force-dynamic';

/** Public status page (docs/14 §8): component health + current/upcoming maintenance. No internals exposed. */
export default async function StatusPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('status');
  const tenant = await requireTenant();
  const [{ ok, checks }, windows] = await Promise.all([readiness(), upcomingWindows()]);
  const mine = windows.filter((w) => w.academyId === null || w.academyId === tenant.id);
  const ar = locale === 'ar';
  const when = (d: Date) => formatDate(d, locale, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <div className="min-h-dvh bg-bg">
      <header className="bg-brand text-white"><div className="max-w-2xl mx-auto px-4 h-16 flex items-center"><A href={`/${locale}`} className="font-bold flex items-center gap-3 min-w-0"><BrandLogo height={32} className="-ms-2" /><span className="truncate">{ar ? tenant.nameAr : tenant.nameEn}</span></A></div></header>
      <main className="max-w-2xl mx-auto px-4 py-10 flex flex-col gap-4">
        <h1 className="text-h1 font-bold">{t('title')}</h1>
        <Card className={`flex items-center gap-3 ${ok ? 'border-success/40' : 'border-warning/40'}`} data-testid="status-overall">
          {ok ? <CheckCircle2 className="size-6 text-success" aria-hidden /> : <AlertTriangle className="size-6 text-warning" aria-hidden />}
          <b className={ok ? 'text-success' : 'text-warning'}>{ok ? t('allOk') : t('degraded')}</b>
        </Card>
        <Card>
          <CardHeader title={t('components')} />
          <ul className="flex flex-col">
            {checks.map((c) => (
              <li key={c.name} className="flex justify-between py-2 border-b border-border last:border-0">
                <span>{t(`c.${c.name}`)}</span>
                <span className={c.ok ? 'text-success font-semibold' : 'text-warning font-semibold'}>{c.ok ? t('operational') : t('down')}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title={t('maintenance')} />
          {mine.length === 0 ? <p className="text-muted">{t('noMaintenance')}</p> : (
            <ul className="flex flex-col gap-3">
              {mine.map((w) => (
                <li key={w.id} className="flex gap-3">
                  <Wrench className="size-5 text-info shrink-0 mt-0.5" aria-hidden />
                  <div>
                    <b className="block">{ar ? w.messageAr : w.messageEn}</b>
                    <span className="text-small text-muted"><bdi>{when(w.startsAt)}</bdi> — <bdi>{when(w.endsAt)}</bdi>{w.readOnly ? ` · ${t('readOnly')}` : ''}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <p className="text-caption text-muted">{t('checkedAt', { time: when(new Date()) })}</p>
      </main>
    </div>
  );
}
