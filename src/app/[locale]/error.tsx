'use client';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

/** Branded 500 — never shows stack traces; shows the correlation digest only (docs/12 §5). */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations('errors');
  return (
    <div data-error-boundary className="min-h-[60vh] grid place-items-center p-6 text-center">
      <div className="max-w-md flex flex-col items-center gap-3">
        <h1 className="text-h1 font-bold">{t('serverTitle')}</h1>
        <p className="text-muted">{t('serverBody')}</p>
        {error.digest ? <code className="text-caption text-subtle" dir="ltr">{error.digest}</code> : null}
        <Button onClick={reset}>{t('retry')}</Button>
      </div>
    </div>
  );
}
