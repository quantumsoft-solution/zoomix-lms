import { getTranslations } from 'next-intl/server';
import { Card, CardHeader, PageHeader } from '@/components/ui/card';
import { navFor } from '@/lib/nav';
import { ICONS } from '@/components/shell/icons';
import type { AppUser } from '@/server/auth/session';
import type { Tenant } from '@/server/tenancy/resolve';
import { A } from '@/components/ui/a';

/** Phase 0/1 role home: greeting + matrix-driven shortcuts. Real dashboards land in phases 2 & 4. */
export async function RoleHome({ user, tenant, locale, phase }: { user: AppUser; tenant: Tenant; locale: string; phase: number }) {
  const t = await getTranslations();
  const name = locale === 'ar' ? user.nameAr : user.nameEn;
  const items = navFor(user.role, locale).filter((i) => i.key !== 'dashboard');
  return (
    <>
      <PageHeader
        title={t('home.greeting', { name })}
        description={t('home.subtitle', { role: t(`roles.${user.role}`), academy: locale === 'ar' ? tenant.nameAr : tenant.nameEn })}
      />
      <Card className="mb-4 bg-ink-900 border-ink-800 text-white">
        <p className="text-nav">{t('home.phaseNote', { phase })}</p>
      </Card>
      <Card>
        <CardHeader title={t('home.quickLinks')} />
        <div className="grid gap-2.5 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
          {items.map((it) => {
            const Icon = ICONS[it.icon];
            return (
              <A key={it.key} href={it.href} className="flex items-center gap-3 p-3 border border-border rounded-[12px] hover:border-primary-200 hover:bg-surface-2 transition-colors">
                <span className="size-10 rounded-[11px] grid place-items-center bg-primary-50 text-primary-600">
                  <Icon className="size-5" strokeWidth={1.75} />
                </span>
                <b className="font-semibold">{t(`nav.${it.key}`)}</b>
              </A>
            );
          })}
        </div>
      </Card>
    </>
  );
}
