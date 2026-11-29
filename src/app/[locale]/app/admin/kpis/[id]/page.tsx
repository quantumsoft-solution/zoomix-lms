import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { KpiCyclePage } from '@/components/completion/pages';

export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'admin', 'kpis', 'view');
  return <KpiCyclePage ctx={ctx} locale={locale} base={`/${locale}/app/admin/kpis`} id={id} />;
}
