import * as React from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Card } from './card';
import { A } from '@/components/ui/a';

const tints = {
  primary: 'bg-primary-50 text-primary-600',
  danger: 'bg-danger-bg text-danger',
  online: 'bg-online-bg text-mode-online',
  warning: 'bg-warning-bg text-warning',
  success: 'bg-success-bg text-success',
} as const;

export function StatCard({
  icon: Icon,
  tint = 'primary',
  label,
  value,
  unit,
  delta,
  deltaDir,
  foot,
  children,
  href,
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  tint?: keyof typeof tints;
  label: React.ReactNode;
  value: React.ReactNode;
  unit?: React.ReactNode;
  delta?: React.ReactNode;
  deltaDir?: 'up' | 'down';
  foot?: React.ReactNode;
  children?: React.ReactNode;
  href?: string;
}) {
  const body = (
    <Card className={cn('flex flex-col gap-2.5 h-full', href && 'hover:border-primary-200 transition-colors')}>
      <div className={cn('size-10 rounded-[11px] grid place-items-center', tints[tint])}>
        <Icon className="size-5" strokeWidth={1.75} />
      </div>
      <div className="text-small font-medium text-muted">{label}</div>
      <div className="text-kpi font-bold num">
        {value}
        {unit ? <small className="text-body font-medium text-muted ms-1">{unit}</small> : null}
      </div>
      {children}
      {delta || foot ? (
        <div className="flex flex-wrap items-center gap-2 text-caption font-normal text-muted">
          {delta ? (
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 leading-[22px] font-semibold',
                deltaDir === 'down' ? 'bg-danger-bg text-danger' : 'bg-success-bg text-success',
              )}
            >
              {deltaDir === 'down' ? <TrendingDown className="size-3" /> : <TrendingUp className="size-3" />}
              {delta}
            </span>
          ) : null}
          {foot}
        </div>
      ) : null}
    </Card>
  );
  return href ? (
    <A href={href} className="block">
      {body}
    </A>
  ) : (
    body
  );
}
