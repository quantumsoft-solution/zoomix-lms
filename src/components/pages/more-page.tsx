import { getTranslations } from 'next-intl/server';
import { ChevronLeft, ChevronRight, Bell, UserRound } from 'lucide-react';
import { Card, PageHeader } from '@/components/ui/card';
import { bottomTabsFor, navFor } from '@/lib/nav';
import { ICONS } from '@/components/shell/icons';
import type { AppUser } from '@/server/auth/session';
import { A } from '@/components/ui/a';

/** Mobile "More" tab (docs/06): every matrix-allowed screen not already in the bottom tab bar. */
export async function MorePage({ user, locale }: { user: AppUser; locale: string }) {
  const t = await getTranslations();
  const inTabs = new Set((bottomTabsFor(user.role, locale) ?? []).map((i) => i.href));
  const items = navFor(user.role, locale).filter((i) => !inTabs.has(i.href) && i.key !== 'dashboard');
  const Chevron = locale === 'ar' ? ChevronLeft : ChevronRight;
  const rows = [
    ...items.map((i) => ({ key: i.key, href: i.href, Icon: ICONS[i.icon], label: t(`nav.${i.key}`) })),
    { key: 'notifications', href: `/${locale}/app/notifications`, Icon: Bell, label: t('nav.notifications') },
    { key: 'profile', href: `/${locale}/app/profile`, Icon: UserRound, label: t('nav.profile') },
  ];
  return (
    <>
      <PageHeader title={t('nav.more')} />
      <Card className="p-0">
        <ul>
          {rows.map(({ key, href, Icon, label }) => (
            <li key={key} className="border-b border-border last:border-0">
              <A href={href} className="flex items-center gap-3 px-4 min-h-12 py-2 hover:bg-surface-2">
                <span className="size-9 rounded-[10px] grid place-items-center bg-primary-50 text-primary-600" aria-hidden>
                  <Icon className="size-5" strokeWidth={1.75} />
                </span>
                <span className="flex-1 font-medium">{label}</span>
                <Chevron className="size-4 text-subtle" aria-hidden />
              </A>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
