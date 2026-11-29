import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { RequestsPage } from '@/components/reception/requests-page';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'reception', 'registration', 'update');
  return <RequestsPage ctx={ctx} locale={locale} registerBase={`/${locale}/app/reception/register`} />;
}
