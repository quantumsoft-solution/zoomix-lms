import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { ApprovalsPage } from '@/components/academic/pages';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'head', 'content', 'approve');
  return <ApprovalsPage ctx={ctx} locale={locale} />;
}
