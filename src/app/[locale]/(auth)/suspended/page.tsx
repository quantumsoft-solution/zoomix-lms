import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AuthFrame } from '../auth-frame';

export default async function SuspendedPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('auth');
  return (
    <AuthFrame title={t('suspendedTitle')}>
      <p className="text-muted">{t('suspendedBody')}</p>
    </AuthFrame>
  );
}
