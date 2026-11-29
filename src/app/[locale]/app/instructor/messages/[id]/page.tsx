import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { ThreadPage } from '@/components/academic/pages';

export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'instructor', 'communication', 'message');
  return <ThreadPage ctx={ctx} locale={locale} base={`/${locale}/app/instructor`} id={id} />;
}
