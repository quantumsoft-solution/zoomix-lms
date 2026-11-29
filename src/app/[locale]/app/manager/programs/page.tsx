import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { ProgramsListPage } from '@/components/programs/programs-pages';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'manager', 'programs', 'view');
  return <ProgramsListPage ctx={ctx} locale={locale} base={`/${locale}/app/manager/programs`} />;
}
