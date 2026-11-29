import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { StudentFinalProjectPage } from '@/components/academic/pages';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'student', 'finalProjects', 'submit');
  return <StudentFinalProjectPage ctx={ctx} locale={locale} />;
}
