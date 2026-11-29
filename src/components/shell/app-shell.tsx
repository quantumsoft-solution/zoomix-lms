'use client';
import * as React from 'react';
import { useTranslations } from 'next-intl';
import type { NavItem } from '@/lib/nav';
import { cn } from '@/lib/utils';
import { MobileDrawer, Sidebar, type SidebarProps } from './sidebar';
import { Topbar, type TopbarProps } from './topbar';
import { BottomTabs } from './bottom-tabs';
import { A } from '@/components/ui/a';

export function AppShell({
  sidebar,
  topbar,
  bottomTabs,
  impersonation,
  children,
}: {
  impersonation?: { active: boolean } | null;
  sidebar: SidebarProps;
  topbar: Omit<TopbarProps, 'onOpenMenu'>;
  bottomTabs: NavItem[] | null;
  children: React.ReactNode;
}) {
  const t = useTranslations('shell');
  const [open, setOpen] = React.useState(false);
  const close = React.useCallback(() => setOpen(false), []);
  return (
    <div className="flex min-h-dvh">
      <A href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:start-2 focus:z-[70] bg-surface px-3 py-2 rounded-md">
        {t('skipToContent')}
      </A>
      <Sidebar {...sidebar} />
      <MobileDrawer {...sidebar} open={open} onClose={close} />
      <div className="flex-1 min-w-0 flex flex-col">
        {impersonation?.active ? (
          <div role="alert" className="bg-danger text-white text-small font-semibold px-4 py-2 text-center no-print">
            {t('impersonation')}
          </div>
        ) : null}
        <Topbar {...topbar} onOpenMenu={() => setOpen(true)} />
        <main id="main" className={cn('flex-1 w-full max-w-[1440px] p-4 md:p-7', bottomTabs && 'pb-24 md:pb-7')}>
          {children}
        </main>
      </div>
      {bottomTabs ? <BottomTabs items={bottomTabs} homeHref={sidebar.homeHref} /> : null}
    </div>
  );
}
