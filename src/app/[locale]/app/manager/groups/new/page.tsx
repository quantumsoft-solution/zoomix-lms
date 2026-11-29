import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { GroupNewPage } from '@/components/groups/groups-pages';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'manager', 'groups', 'create');
  return <GroupNewPage ctx={ctx} locale={locale} base={`/${locale}/app/manager/groups`} />;
}
