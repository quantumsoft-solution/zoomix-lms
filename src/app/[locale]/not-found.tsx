import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

export default async function NotFound() {
  const t = await getTranslations('errors');
  return (
    <div className="min-h-dvh grid place-items-center p-6 text-center">
      <div className="max-w-md flex flex-col items-center gap-3">
        <div className="text-[72px] leading-none font-bold text-primary-600 num">{'404'}</div>
        <h1 className="text-h1 font-bold">{t('notFoundTitle')}</h1>
        <p className="text-muted">{t('notFoundBody')}</p>
        <Button asChild className="mt-2">
          <Link href="/">{t('goHome')}</Link>
        </Button>
      </div>
    </div>
  );
}
