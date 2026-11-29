import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { StudentCoursePage } from '@/components/academic/pages';

export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'student', 'content', 'view');
  return <StudentCoursePage ctx={ctx} locale={locale} base={`/${locale}/app/student`} groupId={id} />;
}
