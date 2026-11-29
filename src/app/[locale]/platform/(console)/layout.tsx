import type { ReactNode } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { LogOut } from 'lucide-react';
import { requirePlatform } from '@/server/platform/guard';
import { platformLogoutAction } from '../actions';
import { A } from '@/components/ui/a';

export default async function ConsoleLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const s = await requirePlatform(locale);
  const t = await getTranslations();
  return (
    <div className="min-h-dvh">
      <header className="bg-ink-900 text-white">
        <div className="max-w-[1200px] mx-auto px-4 md:px-8 h-16 flex items-center gap-3">
          <div className="size-9 rounded-[10px] grid place-items-center text-ink-900 font-bold bg-accent-500">{'Z'}</div>
          <A href={`/${locale}/platform`} className="font-bold flex-1">{t('platform.title')}</A>
          <span className="text-nav text-small hidden sm:inline">{locale === 'ar' ? s.user.nameAr : s.user.nameEn}</span>
          <form action={platformLogoutAction.bind(null, locale)}>
            <button aria-label={t('shell.logout')} className="size-9 grid place-items-center rounded-md text-nav hover:bg-white/10 cursor-pointer"><LogOut className="size-[18px]" /></button>
          </form>
        </div>
      </header>
      <main className="max-w-[1200px] mx-auto px-4 md:px-8 py-8">{children}</main>
    </div>
  );
}
