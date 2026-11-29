import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AuthFrame } from '../auth-frame';
import { ForgotForm } from '../forms';
import { A } from '@/components/ui/a';

export default async function ForgotPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('auth');
  return (
    <AuthFrame
      title={t('forgotTitle')}
      subtitle={t('forgotSubtitle')}
      foot={<A className="text-primary-600 font-medium" href={`/${locale}/login`}>{t('backToLogin')}</A>}
    >
      <ForgotForm />
    </AuthFrame>
  );
}
