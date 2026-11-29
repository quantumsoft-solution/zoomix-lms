import { setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { getBranchFilter } from '@/server/branch-filter';
import { WeekSchedule } from '@/components/schedule/week-schedule';

export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ week?: string; day?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx, user } = await guardPage(locale, 'instructor', 'schedule', 'view');
  const { week, day } = await searchParams;
  return <WeekSchedule ctx={ctx} locale={locale} base={`/${locale}/app/instructor/schedule`} sessionBase={`/${locale}/app/instructor/sessions`} week={week} day={day} branchId={await getBranchFilter(user, 'schedule')} />;
}
