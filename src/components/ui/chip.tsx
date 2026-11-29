import * as React from 'react';
import { Building2, Video, SplitSquareHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'gray' | 'primary';

const toneCls: Record<Tone, string> = {
  success: 'bg-success-bg text-success',
  warning: 'bg-warning-bg text-warning',
  danger: 'bg-danger-bg text-danger',
  info: 'bg-info-bg text-info',
  gray: 'bg-chip-gray text-muted',
  primary: 'bg-primary-50 text-primary-600',
};

/** Status → tone map (docs/07 §4 Status chip). */
const STATUS_TONES: Record<string, Tone> = {
  DRAFT: 'gray',
  PENDING: 'warning',
  SUBMITTED: 'warning',
  PARTIAL: 'warning',
  NOMINATED: 'warning',
  EVALUATED: 'warning',
  NEW: 'info',
  CONTACTED: 'info',
  PLACEMENT_SCHEDULED: 'info',
  APPROVED: 'success',
  PAID: 'success',
  HELD: 'success',
  ACTIVE: 'success',
  RUNNING: 'success',
  ISSUED: 'success',
  HANDED_OVER: 'success',
  ENROLLED: 'success',
  ACCEPTED: 'success',
  COMPLETED: 'primary',
  PUBLISHED: 'success',
  PRESENT: 'success',
  REJECTED: 'danger',
  RETURNED: 'danger',
  OVERDUE: 'danger',
  REVOKED: 'danger',
  ABSENT: 'danger',
  FAILED: 'danger',
  SCHEDULED: 'info',
  OPEN: 'info',
  PLANNED: 'gray',
  CANCELLED: 'gray',
  WITHDRAWN: 'gray',
  WAIVED: 'gray',
  VOID: 'gray',
  MAKEUP: 'primary',
  LATE: 'warning',
  EXCUSED: 'info',
  ELIGIBLE: 'primary',
  WAITING: 'warning',
};

export function toneOf(status: string): Tone {
  return STATUS_TONES[status] ?? 'gray';
}

export function Chip({
  tone = 'gray',
  dot = true,
  strike,
  className,
  children,
}: {
  tone?: Tone;
  dot?: boolean;
  strike?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-caption font-medium whitespace-nowrap',
        toneCls[tone],
        strike && 'line-through',
        className,
      )}
    >
      {dot ? <span aria-hidden className="size-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}

export function StatusChip({ status, label }: { status: string; label: React.ReactNode }) {
  return (
    <Chip tone={toneOf(status)} strike={status === 'CANCELLED'}>
      {label}
    </Chip>
  );
}

const modeCls = {
  IN_PERSON: 'bg-primary-50 text-mode-inperson',
  ONLINE: 'bg-online-bg text-mode-online',
  HYBRID: 'bg-warning-bg text-mode-hybrid',
} as const;
const modeIcon = { IN_PERSON: Building2, ONLINE: Video, HYBRID: SplitSquareHorizontal } as const;

export function ModeChip({ mode, label }: { mode: keyof typeof modeCls; label: React.ReactNode }) {
  const Icon = modeIcon[mode];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 h-6 px-2 rounded-sm text-caption font-semibold whitespace-nowrap',
        modeCls[mode],
      )}
    >
      <Icon className="size-3.5" strokeWidth={1.75} aria-hidden />
      {label}
    </span>
  );
}

export function CountBadge({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center justify-center min-w-5 h-[18px] px-1.5 rounded-full bg-accent-500 text-ink-900 text-[11px] font-bold num',
        className,
      )}
    >
      {children}
    </span>
  );
}
