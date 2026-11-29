import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { ManagerDashboard } from '@/components/completion/dashboards';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'manager', 'reports', 'view');
  return <ManagerDashboard ctx={ctx} locale={locale} base={`/${locale}/app/manager`} />;
}
