import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { getBranchFilter } from '@/server/branch-filter';
import { GroupsListPage } from '@/components/groups/groups-pages';

export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx, user } = await guardPage(locale, 'instructor', 'groups', 'view');
  return <GroupsListPage ctx={ctx} locale={locale} base={`/${locale}/app/instructor/groups`} sp={await searchParams} branchFilter={await getBranchFilter(user, 'groups')} mine />;
}
