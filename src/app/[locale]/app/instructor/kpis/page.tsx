import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { MyKpisPage } from '@/components/completion/pages';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'instructor', 'kpis', 'view');
  return <MyKpisPage ctx={ctx} locale={locale} />;
}
