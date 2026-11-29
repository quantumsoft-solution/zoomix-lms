import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { KpiCyclePage } from '@/components/completion/pages';

export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'manager', 'kpis', 'view');
  return <KpiCyclePage ctx={ctx} locale={locale} base={`/${locale}/app/manager/kpis`} id={id} />;
}
