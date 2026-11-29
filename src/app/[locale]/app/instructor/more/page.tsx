import { setRequestLocale } from 'next-intl/server';
import { guardArea } from '@/server/area';
import { MorePage } from '@/components/pages/more-page';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { user } = await guardArea(locale, 'instructor');
  return <MorePage user={user} locale={locale} />;
}
