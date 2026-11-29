import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { UsersListPage } from '@/components/users/users-list-page';

export default async function ReceptionStudents({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'reception', 'users', 'view');
  return <UsersListPage ctx={ctx} locale={locale} sp={await searchParams} base={`/${locale}/app/reception/students`} studentsOnly canCreate />;
}
