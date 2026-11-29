import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AuthFrame } from '../auth-frame';
import { ResetForm } from '../forms';

export default async function ResetPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ token?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('auth');
  const { token = '' } = await searchParams;
  return (
    <AuthFrame title={t('resetTitle')}>
      <ResetForm token={token} />
    </AuthFrame>
  );
}
