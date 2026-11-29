import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { ProgramDetailPage } from '@/components/programs/programs-pages';

export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'admin', 'programs', 'view');
  return <ProgramDetailPage ctx={ctx} locale={locale} base={`/${locale}/app/admin/programs`} id={id} />;
}
