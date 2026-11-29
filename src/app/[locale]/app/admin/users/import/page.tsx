import { getTranslations, setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { Card, PageHeader } from '@/components/ui/card';
import { UserImport } from '@/components/users/user-import';
import { A } from '@/components/ui/a';

export default async function ImportUsers({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await guardPage(locale, 'admin', 'users', 'create');
  const t = await getTranslations();
  return (
    <>
      <PageHeader
        title={t('users.import.title')}
        description={t('users.import.subtitle')}
        actions={<A className="text-primary-600 font-medium" href={`/${locale}/app/admin/users`}>{t('common.backToList')}</A>}
      />
      <Card className="max-w-4xl">
        <UserImport />
      </Card>
    </>
  );
}
