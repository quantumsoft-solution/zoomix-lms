import { getTranslations, setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { Card, CardHeader, PageHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { MigrationImport } from '@/components/users/migration-import';
import { A } from '@/components/ui/a';

export default async function DataMigration({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await guardPage(locale, 'admin', 'groups', 'create');
  const t = await getTranslations();
  return (
    <>
      <PageHeader title={t('migration.title')} description={t('migration.subtitle')} />
      <p className="mb-4 text-muted">{t('migration.order')}</p>
      <div className="grid gap-4 max-w-4xl">
        <Card>
          <CardHeader title={t('migration.users.title')} />
          <p className="text-muted mb-3">{t('migration.users.body')}</p>
          <Button asChild variant="secondary" size="sm"><A href={`/${locale}/app/admin/users/import`}>{t('migration.users.open')}</A></Button>
        </Card>
        <Card>
          <CardHeader title={t('migration.groups.title')} />
          <p className="text-muted mb-3">{t('migration.groups.body')}</p>
          <MigrationImport kind="groups" />
        </Card>
        <Card>
          <CardHeader title={t('migration.balances.title')} />
          <p className="text-muted mb-3">{t('migration.balances.body')}</p>
          <MigrationImport kind="balances" />
        </Card>
      </div>
    </>
  );
}
