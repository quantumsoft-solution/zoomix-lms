'use client';
import * as React from 'react';
import { useTranslations } from 'next-intl';
import { useToast } from '@/components/ui/toast';
import { Dialog, Modal } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { stepUpAction } from '@/app/[locale]/app/security-actions';

type Result<R> =
  | { ok: true; data: R }
  | { ok: false; error: string; params?: Record<string, string | number>; fieldErrors?: Record<string, string[]>; current?: unknown };

const StepUpCtx = React.createContext<() => Promise<boolean>>(async () => false);

/** Global step-up dialog (docs/12 §2.6): asks for password (+ TOTP) and resolves true on success. */
export function StepUpProvider({ children, needsCode }: { children: React.ReactNode; needsCode: boolean }) {
  const t = useTranslations('stepUp');
  const tc = useTranslations('common');
  const [open, setOpen] = React.useState(false);
  const [error, setError] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const resolver = React.useRef<((v: boolean) => void) | null>(null);
  const ask = React.useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        resolver.current = resolve;
        setError(false);
        setOpen(true);
      }),
    [],
  );
  const close = (v: boolean) => {
    setOpen(false);
    resolver.current?.(v);
    resolver.current = null;
  };
  return (
    <StepUpCtx.Provider value={ask}>
      {children}
      <Dialog open={open} onOpenChange={(o) => !o && close(false)}>
        <Modal title={t('title')} description={t('body')} closeLabel={tc('close')}>
          <form
            className="flex flex-col gap-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              setPending(true);
              const r = await stepUpAction({ password: String(fd.get('password') ?? ''), code: String(fd.get('code') ?? '') });
              setPending(false);
              if (r.ok) close(true);
              else setError(true);
            }}
          >
            {error ? <p role="alert" className="text-danger font-medium">{t('failed')}</p> : null}
            <Field label={t('password')} htmlFor="su-password">
              <Input id="su-password" name="password" type="password" autoComplete="current-password" required autoFocus />
            </Field>
            {needsCode ? (
              <Field label={t('code')} htmlFor="su-code">
                <Input id="su-code" name="code" inputMode="numeric" autoComplete="one-time-code" dir="ltr" />
              </Field>
            ) : null}
            <div className="flex justify-end gap-2.5">
              <Button type="button" variant="secondary" onClick={() => close(false)}>{tc('cancel')}</Button>
              <Button type="submit" disabled={pending}>{tc('confirm')}</Button>
            </div>
          </form>
        </Modal>
      </Dialog>
    </StepUpCtx.Provider>
  );
}

/**
 * Call a defineAction() server action: toasts localized errors, handles step-up (re-asks & retries once),
 * returns the result for field-level handling.
 */
export function useAction<I, R>(action: (input: I) => Promise<Result<R>>, opts: { successMessage?: string } = {}) {
  const t = useTranslations('errors');
  const toast = useToast();
  const askStepUp = React.useContext(StepUpCtx);
  const [pending, setPending] = React.useState(false);
  const run = React.useCallback(
    async (input: I): Promise<Result<R>> => {
      setPending(true);
      try {
        let r = await action(input);
        if (!r.ok && r.error === 'stepUpRequired' && (await askStepUp())) r = await action(input);
        if (r.ok) {
          if (opts.successMessage) toast('success', opts.successMessage);
        } else if (r.error !== 'stepUpRequired') {
          // validation errors are toasted too (forms that render field errors show them in addition)
          toast('danger', t.has(r.error) ? t(r.error, r.params ?? {}) : t('server', { ref: '' }));
        }
        return r;
      } catch {
        toast('danger', t('network'));
        return { ok: false, error: 'network' };
      } finally {
        setPending(false);
      }
    },
    [action, askStepUp, opts.successMessage, t, toast],
  );
  return { run, pending };
}

/** Stable per-form idempotency key (docs/14 §1): created when the form opens, reused on retries. */
export function useIdempotencyKey() {
  const [key, setKey] = React.useState(() => crypto.randomUUID().replace(/-/g, ''));
  return { key, renew: () => setKey(crypto.randomUUID().replace(/-/g, '')) };
}
