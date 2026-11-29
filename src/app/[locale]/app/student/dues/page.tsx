import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { StudentDuesPage } from '@/components/pages/dashboards';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'student', 'payments', 'view');
  return <StudentDuesPage ctx={ctx} locale={locale} />;
}
