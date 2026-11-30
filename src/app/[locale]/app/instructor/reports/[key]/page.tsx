import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { ReportsPage } from '@/components/completion/pages';

export default async function Page({ params, searchParams }: { params: Promise<{ locale: string; key: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale, key } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'instructor', 'reports', 'view');
  return <ReportsPage ctx={ctx} locale={locale} base={`/${locale}/app/instructor/reports`} reportKey={key} sp={await searchParams} />;
}
