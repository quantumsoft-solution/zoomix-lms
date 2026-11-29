'use client';
import * as React from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cn } from '@/lib/utils';
import { A } from '@/components/ui/a';

export const Tabs = TabsPrimitive.Root;

export function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn('flex gap-5 border-b border-border overflow-x-auto mb-5', className)}
      {...props}
    />
  );
}

export function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'h-10 -mb-px border-b-2 border-transparent text-muted font-medium whitespace-nowrap cursor-pointer data-[state=active]:border-primary-600 data-[state=active]:text-primary-600 hover:text-text',
        className,
      )}
      {...props}
    />
  );
}

export const TabsContent = TabsPrimitive.Content;

/** Link-based tabs for server pages. */
export function LinkTabs({ items, active }: { items: { href: string; label: React.ReactNode; key: string }[]; active: string }) {
  return (
    <nav className="flex gap-5 border-b border-border overflow-x-auto mb-5">
      {items.map((it) => (
        <A
          key={it.key}
          href={it.href}
          aria-current={it.key === active ? 'page' : undefined}
          className={cn(
            'h-10 inline-flex items-center -mb-px border-b-2 border-transparent text-muted font-medium whitespace-nowrap hover:text-text',
            it.key === active && 'border-primary-600 text-primary-600',
          )}
        >
          {it.label}
        </A>
      ))}
    </nav>
  );
}
