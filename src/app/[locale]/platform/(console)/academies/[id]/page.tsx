import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Card, CardHeader, PageHeader } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { StatCard } from '@/components/ui/stat-card';
import { GraduationCap, Building2, Users, Layers } from 'lucide-react';
import { requirePlatform } from '@/server/platform/guard';
import { academyUsage, listAcademies } from '@/server/platform/academies';
import { formatDate } from '@/lib/format';
import { InviteAdminForm, PlanForm, StatusForm } from '../../../forms';

const NEXT = { ONBOARDING: ['ACTIVE', 'SUSPENDED', 'PENDING_DELETION'], ACTIVE: ['SUSPENDED', 'PENDING_DELETION'], SUSPENDED: ['ACTIVE', 'PENDING_DELETION'], PENDING_DELETION: ['ACTIVE'], DELETED: [] } as const;

export default async function AcademyDetail({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  await requirePlatform(locale);
  const t = await getTranslations();
  const a = (await listAcademies()).find((x) => x.id === id);
  if (!a) notFound();
  const u = await academyUsage(a.id);
  return (
    <>
      <PageHeader title={locale === 'ar' ? a.nameAr : a.nameEn} description={a.slug} actions={<Chip tone={a.status === 'ACTIVE' ? 'success' : 'warning'}>{t(`platform.status.${a.status}`)}</Chip>} />
      {a.deletionScheduledAt ? <Card className="mb-4 bg-warning-bg border-warning-bg text-warning font-medium">{t('platform.deletionAt', { date: formatDate(a.deletionScheduledAt, locale) })}</Card> : null}
      <div className="grid gap-4 grid-cols-2 xl:grid-cols-4 mb-4">
        <StatCard icon={GraduationCap} label={t('platform.students')} value={`${u.students}`} unit={`/ ${a.maxStudents}`} />
        <StatCard icon={Users} tint="online" label={t('platform.staff')} value={`${u.staff}`} />
        <StatCard icon={Building2} tint="warning" label={t('platform.branches')} value={`${u.branches}`} unit={`/ ${a.maxBranches}`} />
        <StatCard icon={Layers} tint="success" label={t('platform.groups')} value={`${u.groups}`} />
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card><CardHeader title={t('platform.plan')} /><PlanForm academyId={a.id} plan={a} /></Card>
        <Card><CardHeader title={t('common.status')} /><StatusForm academyId={a.id} options={[...NEXT[a.status]]} /></Card>
        <Card className="xl:col-span-2"><CardHeader title={t('platform.inviteAdmin')} /><InviteAdminForm academyId={a.id} /></Card>
      </div>
    </>
  );
}
