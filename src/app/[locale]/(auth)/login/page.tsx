import { getTranslations, setRequestLocale } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { getSession } from '@/server/auth/session';
import { ROLE_BASE } from '@/lib/nav';
import { AuthFrame } from '../auth-frame';
import { LoginForm } from '../forms';
import { A } from '@/components/ui/a';

export default async function LoginPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ next?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const s = await getSession();
  if (s && !s.twoFactorPending) redirect(`/${locale}/app/${ROLE_BASE[s.user.role]}`);
  const t = await getTranslations('auth');
  const { next } = await searchParams;
  return (
    <AuthFrame
      title={t('loginTitle')}
      subtitle={t('loginSubtitle')}
      foot={
        <div className="flex flex-wrap justify-between gap-3">
          <A className="text-primary-600 font-medium" href={`/${locale}/forgot-password`}>
            {t('forgot')}
          </A>
          <A className="text-primary-600 font-medium" href={`/${locale}/verify`}>
            {t('verifyCertificate')}
          </A>
        </div>
      }
    >
      <LoginForm next={next} />
    </AuthFrame>
  );
}
