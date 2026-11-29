import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { StudentAssignmentPage } from '@/components/academic/pages';

export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'student', 'assessments', 'submit');
  return <StudentAssignmentPage ctx={ctx} locale={locale} base={`/${locale}/app/student`} id={id} />;
}
