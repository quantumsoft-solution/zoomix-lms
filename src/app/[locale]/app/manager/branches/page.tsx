import { getTranslations, setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { PageHeader } from '@/components/ui/card';
import { listBranchesWithRooms } from '@/server/services/branches';
import { can } from '@/server/auth/permissions';
import { BranchesManager } from '@/components/branches/branches-manager';

export default async function BranchesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx, user } = await guardPage(locale, 'manager', 'branches', 'view');
  const t = await getTranslations();
  const branches = await listBranchesWithRooms(ctx);
  return (
    <>
      <PageHeader title={t('branches.title')} description={t('branches.subtitle')} />
      <BranchesManager branches={branches} canEdit={can(user, 'branches', 'update')} locale={locale} />
    </>
  );
}
