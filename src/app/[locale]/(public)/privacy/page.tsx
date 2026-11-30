import { getTranslations, setRequestLocale } from 'next-intl/server';
import { requireTenant } from '@/server/tenancy/context';
import { Card } from '@/components/ui/card';
import { A } from '@/components/ui/a';
import { CONSENT_VERSION } from '@/lib/privacy';

const SECTIONS = ['who', 'data', 'purposes', 'sharing', 'retention', 'rights', 'security', 'minors'] as const;

/** Privacy notice (Egypt PDPL Law 151/2020, docs/12 §4.5) — linked from every consent checkbox. */
export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('privacy');
  const tenant = await requireTenant();
  const name = locale === 'ar' ? tenant.nameAr : tenant.nameEn;
  return (
    <div className="min-h-dvh bg-bg">
      <header className="bg-ink-900 text-white"><div className="max-w-3xl mx-auto px-4 h-16 flex items-center"><A href={`/${locale}`} className="font-bold">{name}</A></div></header>
      <main className="max-w-3xl mx-auto px-4 py-10">
        <h1 className="text-h1 font-bold">{t('title')}</h1>
        <p className="text-muted mt-1 mb-6">{t('subtitle', { academy: name, version: CONSENT_VERSION })}</p>
        <Card className="flex flex-col gap-5">
          {SECTIONS.map((s) => (
            <section key={s}>
              <h2 className="text-h3 font-semibold mb-1">{t(`s.${s}.h`)}</h2>
              <p className="text-body leading-7">{t(`s.${s}.p`, { academy: name })}</p>
            </section>
          ))}
        </Card>
      </main>
    </div>
  );
}
