import { getTranslations, setRequestLocale } from 'next-intl/server';
import { requireTenant } from '@/server/tenancy/context';
import { tenantDb } from '@/server/db/prisma';
import { requestMeta } from '@/server/auth/session';
import { limit } from '@/server/security/rate-limit';
import { Card } from '@/components/ui/card';
import { A } from '@/components/ui/a';
import { VerifyResult } from '@/components/completion/verify-result';
import { BrandLogo } from '@/components/brand/logo';

export const dynamic = 'force-dynamic';

/** Public verification result: name, program, level, issue date, status only. Rate-limited per IP (M13 AC). */
export default async function VerifyCode({ params }: { params: Promise<{ locale: string; code: string }> }) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  const t = await getTranslations();
  const tenant = await requireTenant();
  const meta = await requestMeta();
  const limited = (await limit(tenant.id, 'verifyPage', meta.ip ?? 'ip')).limited;
  return (
    <div className="min-h-dvh bg-bg">
      <header className="bg-brand text-white"><div className="max-w-xl mx-auto px-4 h-16 flex items-center"><A href={`/${locale}`} className="font-bold flex items-center gap-3 min-w-0"><BrandLogo height={32} className="-ms-2" /><span className="truncate">{locale === 'ar' ? tenant.nameAr : tenant.nameEn}</span></A></div></header>
      <main className="max-w-xl mx-auto px-4 py-10 flex flex-col gap-4">
        <h1 className="text-h1 font-bold">{t('comp.verify.title')}</h1>
        {limited ? <Card className="text-danger font-medium">{t('errors.rateLimited')}</Card> : <VerifyResult db={tenantDb(tenant.id)} code={decodeURIComponent(code).slice(0, 32)} locale={locale} />}
        <A href={`/${locale}/verify`} className="text-primary-600 font-medium">{t('comp.verify.check')}</A>
      </main>
    </div>
  );
}
