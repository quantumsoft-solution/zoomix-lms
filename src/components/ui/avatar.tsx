import { cn, hashIndex, initials } from '@/lib/utils';

const TINTS = [
  'bg-primary-100 text-primary-700',
  'bg-online-bg text-mode-online',
  'bg-warning-bg text-warning',
  'bg-success-bg text-success',
  'bg-info-bg text-info',
  'bg-danger-bg text-danger',
];

export function Avatar({ name, size = 36, className }: { name: string; size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: size <= 32 ? 12 : 13 }}
      className={cn(
        'inline-grid place-items-center rounded-full font-semibold shrink-0',
        TINTS[hashIndex(name, TINTS.length)],
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
