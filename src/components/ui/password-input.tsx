'use client';
import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Eye, EyeOff } from 'lucide-react';
import { Input } from './input';

/** Password field with a show/hide toggle (ASVS V2.1.12). Paste stays allowed (V2.1.11). */
type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> & { meter?: boolean };

/** Live rule checklist for new passwords (ASVS V2.1.8) — mirrors the server policy; the server stays authoritative. */
function Meter({ value }: { value: string }) {
  const t = useTranslations('auth.meter');
  const rules = [
    { k: 'length', ok: value.length >= 10 && value.length <= 128 },
    { k: 'mix', ok: /[A-Za-z\u0600-\u06FF]/.test(value) && /\d/.test(value) },
    { k: 'long', ok: value.length >= 14 },
  ];
  const score = rules.filter((r) => r.ok).length;
  return (
    <div className="mt-1.5" aria-live="polite">
      <div className="flex gap-1" aria-hidden>{[0, 1, 2].map((i) => <i key={i} className={`h-1 flex-1 rounded-full ${i < score ? (score === 3 ? 'bg-success' : 'bg-warning') : 'bg-border'}`} />)}</div>
      <ul className="mt-1 text-caption text-muted flex flex-wrap gap-x-3">{rules.map((r) => <li key={r.k} className={r.ok ? 'text-success' : ''}>{r.ok ? '✓' : '○'} {t(r.k)}</li>)}</ul>
    </div>
  );
}

export const PasswordInput = React.forwardRef<HTMLInputElement, Props>(({ className, meter, onChange, ...props }, ref) => {
  const t = useTranslations('auth');
  const [show, setShow] = React.useState(false);
  const [value, setValue] = React.useState('');
  return (
    <div>
    <div className="relative">
      <Input ref={ref} type={show ? 'text' : 'password'} maxLength={128} className={`pe-11 ${className ?? ''}`} onChange={(e) => { setValue(e.target.value); onChange?.(e); }} {...props} />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? t('hidePassword') : t('showPassword')}
        aria-pressed={show}
        aria-controls={props.id}
        className="absolute inset-y-0 end-0 w-10 grid place-items-center text-muted hover:text-text"
      >
        {show ? <EyeOff className="size-[18px]" aria-hidden /> : <Eye className="size-[18px]" aria-hidden />}
      </button>
    </div>
    {meter ? <Meter value={value} /> : null}
    </div>
  );
});
PasswordInput.displayName = 'PasswordInput';
