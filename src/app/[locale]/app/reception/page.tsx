import { setRequestLocale } from 'next-intl/server';
import { AnnouncementFeed } from '@/components/completion/pages';
import { guardArea } from '@/server/area';
import { ReceptionDashboard } from '@/components/pages/dashboards';

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardArea(locale, 'reception');
  return (
    <>
      <ReceptionDashboard ctx={ctx} locale={locale} />
      <div className="mt-4"><AnnouncementFeed ctx={ctx} locale={locale} /></div>
    </>
  );
}
