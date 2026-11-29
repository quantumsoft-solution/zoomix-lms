'use client';
import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import { Bell, Building2, LogOut, Menu, Moon, Search, Sun, UserRound } from 'lucide-react';
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from '@/components/ui/dropdown';
import { Avatar } from '@/components/ui/avatar';
import { logoutAction, setBranchFilterAction, setLocalePreferenceAction, setThemeAction } from '@/app/[locale]/app/shell-actions';
import { A } from '@/components/ui/a';

export interface TopbarProps {
  branches: { id: string; name: string }[] | null; // null → no switcher
  branchId: string | null;
  fixedBranchName: string | null; // receptionist
  unread: number;
  user: { name: string; roleLabel: string };
  notificationsHref: string;
  profileHref: string;
  dark: boolean;
  onOpenMenu: () => void;
}

export function Topbar(p: TopbarProps) {
  const t = useTranslations('shell');
  const locale = useLocale();
  const pathname = usePathname();
  const [pending, start] = React.useTransition();
  const other = locale === 'ar' ? 'en' : 'ar';
  const switchHref = pathname.replace(/^\/(ar|en)(?=\/|$)/, `/${other}`);

  return (
    <header className="sticky top-0 z-20 h-16 bg-surface border-b border-border flex items-center gap-2.5 md:gap-3.5 px-4 md:px-7 no-print">
      <button
        type="button"
        aria-label={t('openMenu')}
        onClick={p.onOpenMenu}
        className="lg:hidden size-10 rounded-[10px] border border-border grid place-items-center text-muted"
      >
        <Menu className="size-5" />
      </button>
      <form action="" role="search" className="hidden md:flex flex-1 max-w-[440px] items-center gap-2 h-10 border border-border bg-surface-2 rounded-[10px] px-3 text-subtle">
        <Search className="size-[18px]" />
        <input aria-label={t('search')} placeholder={t('search')} className="flex-1 bg-transparent outline-none text-text placeholder:text-subtle" />
      </form>
      <div className="flex-1" />
      {p.branches ? (
        <label className="flex items-center gap-2 h-10 ps-3 pe-2 border border-border-strong rounded-[10px] font-medium bg-surface">
          <Building2 className="size-[18px] text-muted" />
          <span className="sr-only">{t('branch')}</span>
          <select
            aria-label={t('branch')}
            disabled={pending}
            value={p.branchId ?? 'ALL'}
            onChange={(e) => start(() => setBranchFilterAction(e.target.value))}
            className="bg-transparent outline-none max-w-32 sm:max-w-none cursor-pointer"
          >
            <option value="ALL">{t('allBranches')}</option>
            {p.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
      ) : p.fixedBranchName ? (
        <span className="hidden sm:flex items-center gap-2 h-10 px-3 border border-border rounded-[10px] font-medium bg-surface-2">
          <Building2 className="size-[18px] text-muted" />
          {p.fixedBranchName}
        </span>
      ) : null}
      <A
        href={switchHref}
        hrefLang={other}
        onClick={() => void setLocalePreferenceAction(other as 'ar' | 'en')}
        aria-label={t('language')}
        className="size-10 rounded-[10px] border border-border grid place-items-center font-bold text-small bg-surface"
      >
        {t('languageShort')}
      </A>
      <A
        href={p.notificationsHref}
        aria-label={t('notifications')}
        className="relative size-10 rounded-[10px] border border-border grid place-items-center text-muted bg-surface"
      >
        <Bell className="size-5" />
        {p.unread > 0 ? (
          <span className="absolute top-[9px] end-[10px] size-2 rounded-full bg-danger border-2 border-surface" />
        ) : null}
      </A>
      <Dropdown>
        <DropdownTrigger aria-label={t('userMenu')} className="rounded-full cursor-pointer">
          <Avatar name={p.user.name} />
        </DropdownTrigger>
        <DropdownContent>
          <DropdownLabel>
            <span className="block text-body font-semibold text-text">{p.user.name}</span>
            {p.user.roleLabel}
          </DropdownLabel>
          <DropdownSeparator />
          <DropdownItem asChild>
            <A href={p.profileHref}>
              <UserRound />
              {t('profile')}
            </A>
          </DropdownItem>
          <DropdownItem onSelect={() => start(() => setThemeAction(p.dark ? 'light' : 'dark'))}>
            {p.dark ? <Sun /> : <Moon />}
            {p.dark ? t('lightMode') : t('darkMode')}
          </DropdownItem>
          <DropdownSeparator />
          <DropdownItem onSelect={() => start(() => logoutAction(locale))} className="text-danger [&_svg]:text-danger">
            <LogOut />
            {t('logout')}
          </DropdownItem>
        </DropdownContent>
      </Dropdown>
    </header>
  );
}
