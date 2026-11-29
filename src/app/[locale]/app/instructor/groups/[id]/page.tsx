import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { GroupDetailPage } from '@/components/groups/groups-pages';

export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'instructor', 'groups', 'view');
  return <GroupDetailPage ctx={ctx} locale={locale} base={`/${locale}/app/instructor/groups`} id={id} />;
}
