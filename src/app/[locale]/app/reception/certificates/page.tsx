import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { CertificatesPage } from '@/components/completion/pages';

export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'reception', 'certificates', 'view');
  return <CertificatesPage ctx={ctx} locale={locale} base={`/${locale}/app/reception/certificates`} sp={await searchParams} />;
}
