import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { UsersListPage } from '@/components/users/users-list-page';

export default async function AdminUsers({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'admin', 'users', 'update');
  const base = `/${locale}/app/admin/users`;
  return <UsersListPage ctx={ctx} locale={locale} sp={await searchParams} base={base} studentsOnly={false} canCreate canImport detailHref={(id) => `${base}/${id}`} />;
}
