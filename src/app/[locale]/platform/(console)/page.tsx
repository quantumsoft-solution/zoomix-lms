import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Card, CardHeader, PageHeader } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { DataTable } from '@/components/ui/table';
import { requirePlatform } from '@/server/platform/guard';
import { academyUsage, listAcademies } from '@/server/platform/academies';
import { CancelMaintenanceButton, CreateAcademyForm, MaintenanceForm } from '../forms';
import { upcomingWindows } from '@/server/platform/maintenance';
import { formatDate } from '@/lib/format';

const TONE = { ONBOARDING: 'info', ACTIVE: 'success', SUSPENDED: 'danger', PENDING_DELETION: 'warning', DELETED: 'gray' } as const;

export default async function PlatformHome({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requirePlatform(locale);
  const t = await getTranslations();
  const academies = await listAcademies();
  const usage = await Promise.all(academies.map((a) => academyUsage(a.id)));
  const rows = academies.map((a, i) => ({ ...a, usage: usage[i] }));
  const windows = await upcomingWindows();
  return (
    <>
      <PageHeader title={t('platform.academies')} description={t('platform.noDataAccess')} />
      <Card className="mb-4"><CardHeader title={t('platform.newAcademy')} /><CreateAcademyForm /></Card>
      <Card>
        <DataTable
          rows={rows}
          rowKey={(a) => a.id}
          onRowHref={(a) => `/${locale}/platform/academies/${a.id}`}
          columns={[
            { key: 'n', header: t('common.name'), primary: true, cell: (a) => <span className="font-semibold">{locale === 'ar' ? a.nameAr : a.nameEn} <bdi dir="ltr" className="text-caption text-muted">{a.slug}</bdi></span> },
            { key: 's', header: t('common.status'), cell: (a) => <Chip tone={TONE[a.status]}>{t(`platform.status.${a.status}`)}</Chip> },
            { key: 'p', header: t('platform.plan'), cell: (a) => <bdi dir="ltr">{a.plan}</bdi> },
            { key: 'st', header: t('platform.students'), align: 'end', cell: (a) => <span className="num">{a.usage.students} / {a.maxStudents}</span> },
            { key: 'b', header: t('platform.branches'), align: 'end', cell: (a) => <span className="num">{a.usage.branches} / {a.maxBranches}</span> },
            { key: 'g', header: t('platform.groups'), align: 'end', cell: (a) => <span className="num">{a.usage.groups}</span> },
          ]}
        />
      </Card>
      <Card className="mt-4">
        <CardHeader title={t('platform.mw.title')} sub={t('platform.mw.sub')} />
        <MaintenanceForm academies={academies.map((a) => ({ id: a.id, name: locale === 'ar' ? a.nameAr : a.nameEn }))} />
        {windows.length ? (
          <ul className="mt-4 flex flex-col">
            {windows.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center gap-3 py-2 border-t border-border">
                <span className="flex-1 min-w-48">{locale === 'ar' ? w.messageAr : w.messageEn} · <bdi>{formatDate(w.startsAt, locale, { dateStyle: 'medium', timeStyle: 'short' })}</bdi> — <bdi>{formatDate(w.endsAt, locale, { dateStyle: 'medium', timeStyle: 'short' })}</bdi></span>
                <Chip tone={w.readOnly ? 'warning' : 'info'}>{w.academyId ? academies.find((a) => a.id === w.academyId)?.slug ?? '—' : t('platform.mw.all')}</Chip>
                <CancelMaintenanceButton id={w.id} />
              </li>
            ))}
          </ul>
        ) : null}
      </Card>
    </>
  );
}
