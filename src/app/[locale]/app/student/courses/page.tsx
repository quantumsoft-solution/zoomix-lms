import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { StudentCoursesPage } from '@/components/academic/pages';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'student', 'content', 'view');
  return <StudentCoursesPage ctx={ctx} locale={locale} base={`/${locale}/app/student`} />;
}
