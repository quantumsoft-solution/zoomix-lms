import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ShieldCheck, ShieldAlert } from 'lucide-react';
import { requireUserCtx } from '@/server/auth/session';
import { listSessions } from '@/server/services/auth';
import { Card, CardHeader, PageHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { SessionsCard } from '@/components/users/sessions-card';
import { A } from '@/components/ui/a';

export default async function ProfilePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { user, session } = await requireUserCtx(locale);
  const t = await getTranslations();
  const sessions = (await listSessions(user.academyId, user.id)).map((s) => ({ ...s, current: s.id === session.sessionId, id: s.id.slice(0, 12), ip: s.ip?.replace(/\.\d+$/, '.x') ?? null }));
  return (
    <>
      <PageHeader title={t('profile.title')} description={locale === 'ar' ? user.nameAr : user.nameEn} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title={t('profile.twoFactor')} />
          <div className="flex items-start gap-3">
            {user.totpEnabled ? <ShieldCheck className="size-6 text-success" /> : <ShieldAlert className="size-6 text-warning" />}
            <div className="flex-1">
              <p>{user.totpEnabled ? t('profile.twoFactorOn') : t('profile.twoFactorOff')}</p>
              {user.requires2fa ? <p className="text-caption text-muted mt-1">{t('profile.twoFactorRequired')}</p> : null}
              {!user.totpEnabled ? <Button asChild className="mt-3"><A href={`/${locale}/two-factor`}>{t('profile.enable2fa')}</A></Button> : null}
            </div>
          </div>
        </Card>
        <Card>
          <CardHeader title={t('profile.password')} />
          <Button asChild variant="secondary"><A href={`/${locale}/change-password`}>{t('profile.changePassword')}</A></Button>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title={t('profile.sessions')} sub={t('profile.sessionsNote')} />
          <SessionsCard sessions={sessions} now={new Date()} />
        </Card>
      </div>
    </>
  );
}
