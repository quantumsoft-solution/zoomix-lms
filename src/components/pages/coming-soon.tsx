import { getTranslations } from 'next-intl/server';
import { Construction } from 'lucide-react';
import { Card, PageHeader } from '@/components/ui/card';

export async function ComingSoon({ titleKey, phase }: { titleKey: string; phase: number }) {
  const t = await getTranslations();
  return (
    <>
      <PageHeader title={t(`nav.${titleKey}`)} />
      <Card className="flex flex-col items-center text-center gap-3 py-14">
        <div className="size-14 rounded-[14px] grid place-items-center bg-primary-50 text-primary-600">
          <Construction className="size-7" strokeWidth={1.75} />
        </div>
        <h2 className="text-h2 font-semibold">{t('coming.title')}</h2>
        <p className="text-muted max-w-md">{t('coming.body', { phase })}</p>
      </Card>
    </>
  );
}
