'use client';
import * as React from 'react';
import { cn } from '@/lib/utils';

export type AttStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED';
export const ATT_STATUSES: AttStatus[] = ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'];

const onCls: Record<AttStatus, string> = {
  PRESENT: 'bg-success-bg text-success font-semibold',
  ABSENT: 'bg-danger-bg text-danger font-semibold',
  LATE: 'bg-warning-bg text-warning font-semibold',
  EXCUSED: 'bg-info-bg text-info font-semibold',
};

/** 4 segmented buttons, 44px touch targets (docs/07 Attendance marker). */
export function AttendanceSegment({
  value,
  onChange,
  labels,
  name,
  disabled,
}: {
  value: AttStatus | null;
  onChange: (s: AttStatus) => void;
  labels: Record<AttStatus, string>;
  name: string;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={name} className="flex border border-border-strong rounded-md overflow-hidden shrink-0">
      {ATT_STATUSES.map((s, i) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={value === s}
          disabled={disabled}
          onClick={() => onChange(s)}
          className={cn(
            'h-11 md:h-10 px-2.5 sm:px-3.5 bg-surface text-small font-medium text-muted cursor-pointer',
            i > 0 && 'border-s border-border',
            value === s && onCls[s],
          )}
        >
          {labels[s]}
        </button>
      ))}
    </div>
  );
}
