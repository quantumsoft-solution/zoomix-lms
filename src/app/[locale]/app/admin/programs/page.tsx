import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { ProgramsListPage } from '@/components/programs/programs-pages';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'admin', 'programs', 'view');
  return <ProgramsListPage ctx={ctx} locale={locale} base={`/${locale}/app/admin/programs`} />;
}
