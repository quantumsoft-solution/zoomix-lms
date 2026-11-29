import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { requireTenant } from '@/server/tenancy/context';
import { tenantDb } from '@/server/db/prisma';
import { A } from '@/components/ui/a';

/** Public landing (full version in Phase 2: programs/[slug], register, verify). */
export default async function Landing({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations();
  const tenant = await requireTenant();
  const programs = await tenantDb(tenant.id).program.findMany({
    where: { academyId: tenant.id, isActive: true, deletedAt: null },
    include: { _count: { select: { levels: true } } },
    orderBy: { code: 'asc' },
    take: 50,
  });
  const ar = locale === 'ar';
  return (
    <div className="min-h-dvh">
      <header className="bg-ink-900 text-white">
        <div className="max-w-[1200px] mx-auto px-4 md:px-8 h-16 flex items-center gap-3">
          <div className="size-9 rounded-[10px] grid place-items-center text-accent-500 font-bold bg-[linear-gradient(135deg,var(--primary-500),var(--primary-700))]">{'Z'}</div>
          <b className="flex-1">{ar ? tenant.nameAr : tenant.nameEn}</b>
          <A href={`/${ar ? 'en' : 'ar'}`} className="text-nav text-small font-bold me-2">{t('shell.languageShort')}</A>
          <Button asChild variant="accent" size="sm"><A href={`/${locale}/login`}>{t('landing.signIn')}</A></Button>
        </div>
        <div className="max-w-[1200px] mx-auto px-4 md:px-8 py-16 md:py-24">
          <h1 className="text-[32px] md:text-[44px] leading-tight font-bold max-w-2xl">{t('landing.heroTitle')}</h1>
          <p className="text-nav mt-4 max-w-xl text-h3 font-normal">{t('landing.heroBody')}</p>
          <div className="flex flex-wrap gap-3 mt-8">
            <Button asChild variant="accent" size="lg"><A href={`/${locale}/register`}>{t('landing.register')}</A></Button>
            <Button asChild variant="secondary" size="lg"><A href={`/${locale}/verify`}>{t('landing.verify')}</A></Button>
          </div>
        </div>
      </header>
      <main className="max-w-[1200px] mx-auto px-4 md:px-8 py-12">
        <h2 className="text-h1 font-bold mb-6">{t('landing.programs')}</h2>
        <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
          {programs.map((p) => (
            <Card key={p.id}>
              <span className="text-caption font-semibold text-primary-600" dir="ltr">{p.code}</span>
              <h3 className="text-h3 font-semibold mt-1">{ar ? p.nameAr : p.nameEn}</h3>
              <p className="text-muted mt-1 text-small">{ar ? p.descriptionAr : p.descriptionEn}</p>
              <p className="text-caption text-subtle mt-3">{t('landing.levels', { count: p._count.levels })}</p>
            </Card>
          ))}
        </div>
      </main>
    </div>
  );
}
