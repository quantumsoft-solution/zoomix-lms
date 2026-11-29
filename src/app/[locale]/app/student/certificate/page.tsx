import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { StudentCertificatePage } from '@/components/completion/pages';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'student', 'certificates', 'view');
  return <StudentCertificatePage ctx={ctx} locale={locale} base={`/${locale}/app/student`} />;
}
