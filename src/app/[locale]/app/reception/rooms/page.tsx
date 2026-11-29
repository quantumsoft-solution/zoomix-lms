import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { getBranchFilter } from '@/server/branch-filter';
import { RoomsPage } from '@/components/schedule/rooms-page';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx, user } = await guardPage(locale, 'reception', 'schedule', 'book');
  return <RoomsPage ctx={ctx} locale={locale} branchId={await getBranchFilter(user, 'schedule')} />;
}
