'use client';
import * as React from 'react';
import { useTranslations } from 'next-intl';
import type { NavItem } from '@/lib/nav';
import { cn } from '@/lib/utils';
import { MobileDrawer, Sidebar, type SidebarProps } from './sidebar';
import { Topbar, type TopbarProps } from './topbar';
import { BottomTabs } from './bottom-tabs';
import { A } from '@/components/ui/a';
import { useLocale } from 'next-intl';
import { endSupportAction } from '@/app/[locale]/app/shell-actions';

export function AppShell({
  sidebar,
  topbar,
  bottomTabs,
  impersonation,
  maintenance,
  children,
}: {
  impersonation?: { active: boolean; endsAt?: string | null } | null;
  maintenance?: { startsAt: string; endsAt: string; message: string; readOnly: boolean; active: boolean }[];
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
        {maintenance?.length ? <MaintenanceBanner windows={maintenance} /> : null}
        {impersonation?.active ? (
          <SupportBanner endsAt={impersonation.endsAt ?? null} label={t('impersonation')} endLabel={t('endSupport')} endsLabel={t('supportEnds')} />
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

/** Maintenance banner (docs/14 §8): from 48 h before; "read-only now" while a read-only window is active. */
function MaintenanceBanner({ windows }: { windows: { startsAt: string; endsAt: string; message: string; readOnly: boolean; active: boolean }[] }) {
  const t = useTranslations('status');
  const locale = useLocale();
  const fmt = (iso: string) => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' }).format(new Date(iso));
  const w = windows[0];
  const active = w.active; // computed on the server (no hydration drift)
  return (
    <div role="status" className={cn('text-small font-medium px-4 py-2 text-center no-print', active && w.readOnly ? 'bg-warning text-white' : 'bg-info-bg text-info')} data-testid="maintenance-banner">
      <span>{w.message}</span> · <bdi>{fmt(w.startsAt)}</bdi> — <bdi>{fmt(w.endsAt)}</bdi>
      {w.readOnly ? <span> · {active ? t('readOnlyNow') : t('readOnly')}</span> : null}
    </div>
  );
}

/** Red banner on every page of a support session (docs/15 §5): end time + "End now". */
function SupportBanner({ endsAt, label, endLabel, endsLabel }: { endsAt: string | null; label: string; endLabel: string; endsLabel: string }) {
  const locale = useLocale();
  const time = endsAt ? new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' }).format(new Date(endsAt)) : null;
  return (
    <div role="alert" className="bg-danger text-white text-small font-semibold px-4 py-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 no-print">
      <span>{label}</span>
      {time ? <span className="num">{endsLabel} {time}</span> : null}
      <form action={endSupportAction.bind(null, locale)}>
        <button type="submit" className="underline underline-offset-2 cursor-pointer">{endLabel}</button>
      </form>
    </div>
  );
}
