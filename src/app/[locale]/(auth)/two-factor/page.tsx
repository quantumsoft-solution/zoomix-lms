import { getTranslations, setRequestLocale } from 'next-intl/server';
import { redirect } from 'next/navigation';
import QRCode from 'qrcode';
import { getSession } from '@/server/auth/session';
import { requireTenant } from '@/server/tenancy/context';
import { startTotpEnrollment } from '@/server/services/auth';
import { otpauthUrl } from '@/server/security/totp';
import { ROLE_BASE } from '@/lib/nav';
import { AuthFrame } from '../auth-frame';
import { EnrollTotpForm, TwoFactorForm } from '../forms';

export default async function TwoFactorPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('auth');
  const tenant = await requireTenant();
  const s = await getSession();
  if (!s) redirect(`/${locale}/login`);
  const next = s.user.mustChangePassword ? `/${locale}/change-password` : `/${locale}/app/${ROLE_BASE[s.user.role]}`;
  if (s.user.totpEnabled) {
    if (!s.twoFactorPending) redirect(next);
    return (
      <AuthFrame title={t('twoFactorTitle')} subtitle={t('twoFactorSubtitle')}>
        <TwoFactorForm />
      </AuthFrame>
    );
  }
  // Not enrolled yet: enrollment is required before any other screen (docs/12 §2.4).
  const secret = await startTotpEnrollment(tenant.id, s.user.id);
  const issuer = locale === 'ar' ? tenant.nameEn : tenant.nameEn;
  const svg = await QRCode.toString(otpauthUrl(secret, s.user.email ?? s.user.id, issuer), { type: 'svg', margin: 1, width: 200 });
  return (
    <AuthFrame title={t('enrollTitle')} subtitle={t('enrollSubtitle')}>
      <div className="flex flex-col items-center gap-3 mb-6">
        <div className="bg-white p-2 rounded-[12px] border border-border size-[216px]" dangerouslySetInnerHTML={{ __html: svg }} />
        <p className="text-caption text-muted">{t('secretKey')}</p>
        <code dir="ltr" className="text-small font-mono bg-surface-2 border border-border rounded-md px-3 py-1.5 break-all text-center">
          {secret.match(/.{1,4}/g)?.join(' ')}
        </code>
      </div>
      <EnrollTotpForm next={next} />
    </AuthFrame>
  );
}
