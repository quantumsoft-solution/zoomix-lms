import { getTranslations, setRequestLocale } from 'next-intl/server';
import { requireTenant } from '@/server/tenancy/context';
import { tenantDb } from '@/server/db/prisma';
import { Card } from '@/components/ui/card';
import { A } from '@/components/ui/a';
import { PublicRegisterForm } from './form';
import { BrandLogo } from '@/components/brand/logo';

export default async function RegisterInterest({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations();
  const tenant = await requireTenant();
  const db = tenantDb(tenant.id);
  const ar = locale === 'ar';
  const [programs, branches] = await Promise.all([
    db.program.findMany({ where: { academyId: tenant.id, isActive: true, deletedAt: null }, orderBy: { code: 'asc' }, take: 100 }),
    db.branch.findMany({ where: { academyId: tenant.id, isActive: true }, orderBy: { code: 'asc' }, take: 50 }),
  ]);
  return (
    <div className="min-h-dvh bg-bg">
      <header className="bg-brand text-white">
        <div className="max-w-3xl mx-auto px-4 h-16 flex items-center gap-3">
          <A href={`/${locale}`} className="font-bold flex-1 flex items-center gap-3 min-w-0"><BrandLogo height={32} className="-ms-2" /><span className="truncate">{ar ? tenant.nameAr : tenant.nameEn}</span></A>
          <A href={`/${locale}/login`} className="text-nav text-small">{t('landing.signIn')}</A>
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-4 py-10">
        <h1 className="text-h1 font-bold">{t('pub.registerTitle')}</h1>
        <p className="text-muted mt-1 mb-6">{t('pub.registerBody')}</p>
        <Card className="relative">
          <PublicRegisterForm programs={programs.map((p) => ({ id: p.id, label: ar ? p.nameAr : p.nameEn }))} branches={branches.map((b) => ({ id: b.id, label: ar ? b.nameAr : b.nameEn }))} />
        </Card>
      </main>
    </div>
  );
}
