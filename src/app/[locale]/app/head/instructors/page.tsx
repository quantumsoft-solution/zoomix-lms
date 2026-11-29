import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { InstructorsPage } from '@/components/completion/pages';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'head', 'kpis', 'update');
  return <InstructorsPage ctx={ctx} locale={locale} base={`/${locale}/app/head/instructors`} />;
}
