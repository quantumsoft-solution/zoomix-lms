import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { AuditPage } from '@/components/system/audit-page';

export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'admin', 'audit', 'view');
  return <AuditPage ctx={ctx} locale={locale} base={`/${locale}/app/admin/audit`} sp={await searchParams} />;
}
