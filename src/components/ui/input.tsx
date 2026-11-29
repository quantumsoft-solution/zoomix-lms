import * as React from 'react';
import { cn } from '@/lib/utils';

const base =
  'w-full h-10 rounded-md border border-border-strong bg-surface px-3 text-body text-text placeholder:text-subtle outline-none transition-shadow focus:border-primary-500 focus:ring-[3px] focus:ring-primary-200 disabled:opacity-60 aria-[invalid=true]:border-danger aria-[invalid=true]:focus:ring-danger-bg';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => <input ref={ref} className={cn(base, className)} {...props} />,
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea ref={ref} className={cn(base, 'h-auto min-h-24 py-2', className)} {...props} />
  ),
);
Textarea.displayName = 'Textarea';

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <select ref={ref} className={cn(base, 'appearance-none bg-no-repeat pe-9 select-chevron', className)} {...props}>
      {children}
    </select>
  ),
);
Select.displayName = 'Select';

export function Field({
  label,
  htmlFor,
  help,
  error,
  required,
  className,
  children,
}: {
  label: React.ReactNode;
  htmlFor?: string;
  help?: React.ReactNode;
  error?: React.ReactNode;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={htmlFor} className="text-small font-medium text-text">
        {label}
        {required ? <span className="text-danger ms-0.5">*</span> : null}
      </label>
      {children}
      {error ? (
        <p className="text-caption font-normal text-danger" role="alert">
          {error}
        </p>
      ) : help ? (
        <p className="text-caption font-normal text-muted">{help}</p>
      ) : null}
    </div>
  );
}

/** Phone input with +20 prefix (Egypt default), LTR inside RTL. */
export const PhoneInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <div dir="ltr" className="relative">
      <span className="absolute inset-y-0 start-3 flex items-center text-muted text-body pointer-events-none">
        {'+20'}
      </span>
      <input ref={ref} type="tel" inputMode="tel" className={cn(base, 'ps-12', className)} {...props} />
    </div>
  ),
);
PhoneInput.displayName = 'PhoneInput';
