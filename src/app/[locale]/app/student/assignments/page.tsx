import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { StudentAssessmentsPage } from '@/components/academic/pages';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'student', 'assessments', 'submit');
  return <StudentAssessmentsPage ctx={ctx} locale={locale} base={`/${locale}/app/student`} />;
}
