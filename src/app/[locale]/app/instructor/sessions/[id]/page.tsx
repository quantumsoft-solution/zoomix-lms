import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { SessionPage } from '@/components/schedule/session-page';

export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'instructor', 'attendance', 'view');
  return <SessionPage ctx={ctx} locale={locale} id={id} back={`/${locale}/app/instructor/schedule`} />;
}
