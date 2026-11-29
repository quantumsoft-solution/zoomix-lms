import * as React from 'react';
import { cn } from '@/lib/utils';

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('bg-surface border border-border rounded-lg shadow-sm p-5 min-w-0', className)}
      {...props}
    />
  );
}

export function CardHeader({
  title,
  action,
  className,
  sub,
}: {
  title: React.ReactNode;
  action?: React.ReactNode;
  sub?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex items-center justify-between gap-3 mb-4', className)}>
      <div className="min-w-0">
        <h3 className="text-h3 font-semibold">{title}</h3>
        {sub ? <p className="text-caption text-muted mt-0.5">{sub}</p> : null}
      </div>
      {action ? <div className="shrink-0 text-small font-medium text-primary-600">{action}</div> : null}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end gap-4 mb-6">
      <div className="min-w-0">
        <h1 className="text-h1 font-bold">{title}</h1>
        {description ? <p className="text-muted mt-0.5">{description}</p> : null}
      </div>
      <div className="flex-1" />
      {actions ? <div className="flex flex-wrap gap-2.5">{actions}</div> : null}
    </div>
  );
}
