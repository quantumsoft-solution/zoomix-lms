import { getTranslations, setRequestLocale } from 'next-intl/server';
import { guardPage } from '@/server/area';
import { Card, PageHeader } from '@/components/ui/card';
import { LinkTabs } from '@/components/ui/tabs';
import { readSection, SETTING_SECTIONS } from '@/server/services/settings-admin';
import { SettingsForm } from '@/components/system/settings-form';
import { CardHeader } from '@/components/ui/card';
import { AcademyExportButton } from '@/components/completion/forms';
import { getTranslations as gt } from 'next-intl/server';

export default async function SettingsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ s?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { ctx } = await guardPage(locale, 'admin', 'settings', 'update');
  const t = await getTranslations('settings');
  const sections = Object.keys(SETTING_SECTIONS);
  const { s } = await searchParams;
  const section = s && sections.includes(s) ? s : 'general';
  const items = await readSection(ctx, section);
  const base = `/${locale}/app/admin/settings`;
  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />
      <LinkTabs active={section} items={sections.map((k) => ({ key: k, href: `${base}?s=${k}`, label: t(`sections.${k}`) }))} />
      <Card className="max-w-4xl"><SettingsForm key={section} section={section} items={items} /></Card>
      {section === 'security' ? <DataExportCard /> : null}
    </>
  );
}

async function DataExportCard() {
  const t = await gt('comp.data');
  return (
    <Card className="max-w-4xl mt-4">
      <CardHeader title={t('title')} />
      <p className="text-small text-muted mb-3">{t('body')}</p>
      <AcademyExportButton />
    </Card>
  );
}
