import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { ProgramNewPage } from '@/components/programs/programs-pages';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await guardPage(locale, 'manager', 'programs', 'create');
  return <ProgramNewPage locale={locale} base={`/${locale}/app/manager/programs`} />;
}
