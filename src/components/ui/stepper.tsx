import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol tabIndex={0} className="flex items-center gap-2 overflow-x-auto pb-1 focus-visible:outline-2 focus-visible:outline-primary-500">
      {steps.map((s, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={s} className="flex items-center gap-2 shrink-0">
            <span
              className={cn(
                'size-7 rounded-full grid place-items-center text-small font-semibold num border',
                done && 'bg-success text-white border-success',
                active && 'bg-primary-600 text-white border-primary-600',
                !done && !active && 'bg-surface text-muted border-border-strong',
              )}
            >
              {done ? <Check className="size-4" /> : i + 1}
            </span>
            <span className={cn('text-small font-medium', active ? 'text-text' : 'text-muted')}>{s}</span>
            {i < steps.length - 1 ? <span aria-hidden className="w-8 h-px bg-border-strong mx-1" /> : null}
          </li>
        );
      })}
    </ol>
  );
}
