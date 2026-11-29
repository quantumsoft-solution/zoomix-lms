import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { UserNewPage } from '@/components/users/user-new-page';

export default async function NewUser({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'reception', 'users', 'create');
  return <UserNewPage ctx={ctx} locale={locale} base={`/${locale}/app/reception/students`} studentsOnly={true} />;
}
