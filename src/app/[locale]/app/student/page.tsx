import { setRequestLocale } from 'next-intl/server';
import { guardArea } from '@/server/area';
import { StudentHome } from '@/components/pages/dashboards';

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardArea(locale, 'student');
  return <StudentHome ctx={ctx} locale={locale} />;
}
