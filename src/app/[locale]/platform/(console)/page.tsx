import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Card, CardHeader, PageHeader } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { DataTable } from '@/components/ui/table';
import { requirePlatform } from '@/server/platform/guard';
import { academyUsage, listAcademies } from '@/server/platform/academies';
import { CreateAcademyForm } from '../forms';

const TONE = { ONBOARDING: 'info', ACTIVE: 'success', SUSPENDED: 'danger', PENDING_DELETION: 'warning', DELETED: 'gray' } as const;

export default async function PlatformHome({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requirePlatform(locale);
  const t = await getTranslations();
  const academies = await listAcademies();
  const usage = await Promise.all(academies.map((a) => academyUsage(a.id)));
  const rows = academies.map((a, i) => ({ ...a, usage: usage[i] }));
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
    </>
  );
}
