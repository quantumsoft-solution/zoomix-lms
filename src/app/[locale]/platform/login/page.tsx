import { getTranslations, setRequestLocale } from 'next-intl/server';
import { assertPlatformHost } from '@/server/platform/guard';
import { AuthFrame } from '../../(auth)/auth-frame';
import { PlatformLoginForm } from '../forms';

export default async function PlatformLogin({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await assertPlatformHost();
  const t = await getTranslations('platform');
  return <AuthFrame title={t('login')} subtitle={t('subtitle')}><PlatformLoginForm /></AuthFrame>;
}
