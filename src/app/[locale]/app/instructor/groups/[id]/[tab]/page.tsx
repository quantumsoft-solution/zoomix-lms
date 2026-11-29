import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { GroupAcademicPage } from '@/components/academic/group-tabs';

export default async function Page({ params, searchParams }: { params: Promise<{ locale: string; id: string; tab: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale, id, tab } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'instructor', 'groups', 'view');
  return <GroupAcademicPage ctx={ctx} locale={locale} base={`/${locale}/app/instructor/groups`} id={id} tab={tab} sp={await searchParams} />;
}
