import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { StudentFile } from '@/components/reception/student-file';

export default async function Page({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'admin', 'users', 'view');
  const { tab = 'profile' } = await searchParams;
  return <StudentFile ctx={ctx} locale={locale} id={id} base={`/${locale}/app/admin`} tab={tab} />;
}
