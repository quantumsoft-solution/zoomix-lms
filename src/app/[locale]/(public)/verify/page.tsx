import { getTranslations, setRequestLocale } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { requireTenant } from '@/server/tenancy/context';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { A } from '@/components/ui/a';
import { BrandLogo } from '@/components/brand/logo';

/** Public certificate verification (M13). The code form GETs to /verify/{code}. */
export default async function VerifyPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ code?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { code } = await searchParams;
  if (code && /^[A-Za-z0-9]{6,16}$/.test(code.trim())) redirect(`/${locale}/verify/${code.trim().toUpperCase()}`);
  const t = await getTranslations();
  const tenant = await requireTenant();
  return (
    <div className="min-h-dvh bg-bg">
      <header className="bg-brand text-white"><div className="max-w-xl mx-auto px-4 h-16 flex items-center"><A href={`/${locale}`} className="font-bold flex items-center gap-3 min-w-0"><BrandLogo height={32} className="-ms-2" /><span className="truncate">{locale === 'ar' ? tenant.nameAr : tenant.nameEn}</span></A></div></header>
      <main className="max-w-xl mx-auto px-4 py-10">
        <h1 className="text-h1 font-bold">{t('comp.verify.title')}</h1>
        <p className="text-muted mt-1 mb-6">{t('comp.verify.body')}</p>
        <Card>
          <form method="get" className="flex flex-wrap items-end gap-3">
            <Field label={t('comp.verify.code')} htmlFor="v-code" className="flex-1 min-w-48"><Input id="v-code" name="code" required pattern="[A-Za-z0-9]{6,16}" dir="ltr" autoComplete="off" className="uppercase tracking-widest" /></Field>
            <Button type="submit">{t('comp.verify.check')}</Button>
          </form>
        </Card>
      </main>
    </div>
  );
}
