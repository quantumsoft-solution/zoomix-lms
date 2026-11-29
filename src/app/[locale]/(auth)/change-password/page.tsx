import { getTranslations, setRequestLocale } from 'next-intl/server';
import { requireUser } from '@/server/auth/session';
import { AuthFrame } from '../auth-frame';
import { ChangePasswordForm } from '../forms';

export default async function ChangePasswordPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireUser(locale, { allowPasswordChange: true });
  const t = await getTranslations('auth');
  return (
    <AuthFrame title={t('changeTitle')} subtitle={t('changeSubtitle')}>
      <ChangePasswordForm />
    </AuthFrame>
  );
}
