import { cn } from '@/lib/utils';

export function Progress({
  value,
  className,
  tone = 'primary',
  label,
}: {
  value: number; // 0..100
  className?: string;
  tone?: 'primary' | 'online' | 'success' | 'danger' | 'warning';
  label?: string;
}) {
  const fill = {
    primary: 'bg-primary-600',
    online: 'bg-mode-online',
    success: 'bg-success',
    danger: 'bg-danger',
    warning: 'bg-warning',
  }[tone];
  const v = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(v)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? `${Math.round(v)}%`}
      className={cn('h-2 bg-primary-100 rounded-full overflow-hidden', className)}
    >
      <i className={cn('block h-full rounded-full', fill)} style={{ width: `${v}%` }} />
    </div>
  );
}

export function ProgressRing({
  value,
  size = 96,
  stroke = 10,
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  children?: React.ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--primary-100)" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke="var(--primary-600)"
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (v / 100) * c}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}
