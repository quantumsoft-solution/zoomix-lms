import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { AdminDashboard } from '@/components/completion/dashboards';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'admin', 'users', 'view');
  return <AdminDashboard ctx={ctx} locale={locale} base={`/${locale}/app/admin`} />;
}
