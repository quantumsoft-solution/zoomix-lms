import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { HeadDashboard } from '@/components/completion/dashboards';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'head', 'content', 'approve');
  return <HeadDashboard ctx={ctx} locale={locale} base={`/${locale}/app/head`} />;
}
