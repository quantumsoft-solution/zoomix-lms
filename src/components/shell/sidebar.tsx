'use client';
import * as React from 'react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { X } from 'lucide-react';
import type { NavItem, NavSection } from '@/lib/nav';
import { cn } from '@/lib/utils';
import { Avatar } from '@/components/ui/avatar';
import { CountBadge } from '@/components/ui/chip';
import { ICONS } from './icons';
import { A } from '@/components/ui/a';

export interface SidebarProps {
  items: NavItem[];
  badges?: Record<string, number>;
  user: { name: string; roleLabel: string };
  homeHref: string;
  homeKey: string;
}

function isActive(pathname: string, href: string, homeHref: string) {
  if (href === homeHref) return pathname === href;
  return pathname === href || pathname.startsWith(href + '/');
}

function NavList({ items, badges, homeHref, homeKey, onNavigate }: Omit<SidebarProps, 'user'> & { onNavigate?: () => void }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const sections: NavSection[] = ['main', 'operations', 'academic', 'monitoring', 'system'];
  return (
    <nav aria-label={t('dashboard')} className="flex flex-col gap-1">
      {sections.map((sec) => {
        const its = items.filter((i) => i.section === sec);
        if (!its.length) return null;
        return (
          <React.Fragment key={sec}>
            {sec !== 'main' ? <div className="text-[11px] font-semibold text-nav-label px-3 pt-3.5 pb-1.5">{t(`sections.${sec}`)}</div> : null}
            {its.map((it) => {
              const Icon = ICONS[it.icon];
              const active = isActive(pathname, it.href, homeHref);
              const label = it.key === 'dashboard' ? t(homeKey) : t(it.key);
              return (
                <A
                  key={it.key}
                  href={it.href}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'relative flex items-center gap-3 h-10 px-3 rounded-[10px] font-medium text-nav transition-colors duration-150',
                    'hover:bg-white/[.04] hover:text-white',
                    active && 'bg-ink-800 text-white before:absolute before:-start-3.5 before:top-2 before:bottom-2 before:w-[3px] before:rounded-[3px] before:bg-accent-500',
                  )}
                >
                  <Icon className={cn('size-5 shrink-0', active && 'text-accent-500')} strokeWidth={1.75} />
                  <span className="truncate">{label}</span>
                  {badges?.[it.key] ? <CountBadge className="ms-auto">{badges[it.key]}</CountBadge> : null}
                </A>
              );
            })}
          </React.Fragment>
        );
      })}
    </nav>
  );
}

function Brand() {
  const t = useTranslations('app');
  return (
    <div className="flex items-center gap-2.5 px-2.5 pt-1 pb-5">
      <div className="size-[38px] rounded-[11px] grid place-items-center text-accent-500 font-bold text-xl bg-[linear-gradient(135deg,var(--primary-500),var(--primary-700))] shadow-[inset_0_0_0_1px_rgba(255,255,255,.12)]">
        {'Z'}
      </div>
      <div>
        <b className="block text-white text-base leading-5">{t('name')}</b>
        <small className="text-caption text-nav-muted">{t('nameLatin')}</small>
      </div>
    </div>
  );
}

function UserFoot({ user }: Pick<SidebarProps, 'user'>) {
  return (
    <div className="mt-auto bg-ink-800 rounded-[14px] p-3.5 flex gap-2.5 items-center">
      <Avatar name={user.name} className="!bg-accent-500 !text-ink-900" />
      <div className="min-w-0">
        <b className="block text-white text-small leading-[18px] truncate">{user.name}</b>
        <small className="text-caption text-nav-muted">{user.roleLabel}</small>
      </div>
    </div>
  );
}

export function Sidebar(props: SidebarProps) {
  return (
    <aside className="hidden lg:flex flex-col gap-1 bg-ink-900 px-3.5 py-5 sticky top-0 h-dvh overflow-y-auto w-[264px] shrink-0 no-print">
      <Brand />
      <NavList {...props} />
      <div className="flex-1 min-h-6" />
      <UserFoot user={props.user} />
    </aside>
  );
}

export function MobileDrawer({ open, onClose, ...props }: SidebarProps & { open: boolean; onClose: () => void }) {
  const t = useTranslations('shell');
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="lg:hidden fixed inset-0 z-50">
      <button aria-label={t('closeMenu')} className="absolute inset-0 bg-ink-950/50" onClick={onClose} />
      <aside className="absolute inset-y-0 start-0 w-[280px] max-w-[85vw] bg-ink-900 px-3.5 py-5 flex flex-col gap-1 overflow-y-auto">
        <div className="flex items-start justify-between">
          <Brand />
          <button aria-label={t('closeMenu')} onClick={onClose} className="size-9 grid place-items-center rounded-md text-nav hover:bg-white/5">
            <X className="size-5" />
          </button>
        </div>
        <NavList {...props} onNavigate={onClose} />
        <div className="flex-1 min-h-6" />
        <UserFoot user={props.user} />
      </aside>
    </div>
  );
}
