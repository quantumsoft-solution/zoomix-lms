import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { ProgramNewPage } from '@/components/programs/programs-pages';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await guardPage(locale, 'admin', 'programs', 'create');
  return <ProgramNewPage locale={locale} base={`/${locale}/app/admin/programs`} />;
}
