'use client';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { NavItem } from '@/lib/nav';
import { cn } from '@/lib/utils';
import { ICONS } from './icons';
import { A } from '@/components/ui/a';

export function BottomTabs({ items, homeHref }: { items: NavItem[]; homeHref: string }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-border pb-safe no-print">
      <div className="flex h-16">
        {items.map((it) => {
          const Icon = ICONS[it.icon];
          const active = it.href === homeHref ? pathname === it.href : pathname.startsWith(it.href);
          return (
            <A
              key={it.key}
              href={it.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex-1 flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-subtle min-w-0',
                active && 'text-primary-600',
              )}
            >
              <Icon className="size-5" strokeWidth={1.75} />
              <span className="truncate max-w-full px-1">{t(it.key)}</span>
            </A>
          );
        })}
      </div>
    </nav>
  );
}
