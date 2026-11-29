import { getTranslations, setRequestLocale } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { getPlatformSession } from '@/server/platform/guard';
import { AuthFrame } from '../../(auth)/auth-frame';
import { Platform2faForm } from '../forms';

export default async function Platform2fa({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const s = await getPlatformSession();
  if (!s) redirect(`/${locale}/platform/login`);
  const t = await getTranslations('auth');
  return <AuthFrame title={t('twoFactorTitle')} subtitle={t('twoFactorSubtitle')}><Platform2faForm /></AuthFrame>;
}
