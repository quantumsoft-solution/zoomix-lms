import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { SurveysHome } from '@/components/completion/pages';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'manager', 'surveys', 'view');
  return <SurveysHome ctx={ctx} locale={locale} base={`/${locale}/app/manager/surveys`} />;
}
