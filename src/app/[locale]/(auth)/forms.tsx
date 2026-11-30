'use client';
import * as React from 'react';
import { useActionState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { PasswordInput } from '@/components/ui/password-input';
import { Field, Input } from '@/components/ui/input';
import { changePasswordAction, enrollTotpAction, forgotAction, loginAction, resetAction, twoFactorAction, type FormState } from './actions';
import { A } from '@/components/ui/a';

function Alert({ children, tone = 'danger' }: { children: React.ReactNode; tone?: 'danger' | 'success' }) {
  return (
    <div role="alert" className={tone === 'danger' ? 'bg-danger-bg text-danger rounded-[10px] px-3.5 py-2.5 font-medium' : 'bg-success-bg text-success rounded-[10px] px-3.5 py-2.5 font-medium'}>
      {children}
    </div>
  );
}

export function LoginForm({ next }: { next?: string }) {
  const t = useTranslations('auth');
  const locale = useLocale();
  const [state, action, pending] = useActionState<FormState, FormData>(loginAction, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      {state.error ? <Alert>{t(`errors.${state.error}`, { minutes: state.minutes ?? 15 })}</Alert> : null}
      <Field label={t('identifier')} htmlFor="identifier">
        <Input id="identifier" name="identifier" autoComplete="username" required dir="ltr" className="text-start" />
      </Field>
      <Field label={t('password')} htmlFor="password">
        <PasswordInput id="password" name="password" autoComplete="current-password" required />
      </Field>
      <Button type="submit" size="lg" disabled={pending}>
        {t('submit')}
      </Button>
    </form>
  );
}

function PasswordErrors({ errors }: { errors?: string[] }) {
  const t = useTranslations('auth.pwErrors');
  if (!errors?.length) return null;
  return (
    <Alert>
      <ul className="list-disc ps-4">
        {errors.map((e) => (
          <li key={e}>{t(e)}</li>
        ))}
      </ul>
    </Alert>
  );
}

export function ChangePasswordForm() {
  const t = useTranslations('auth');
  const locale = useLocale();
  const [state, action, pending] = useActionState<FormState, FormData>(changePasswordAction, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <PasswordErrors errors={state.errors} />
      <Field label={t('currentPassword')} htmlFor="current">
        <PasswordInput id="current" name="current" autoComplete="current-password" required />
      </Field>
      <Field label={t('newPassword')} htmlFor="next" help={t('policy')}>
        <PasswordInput meter id="next" name="next" autoComplete="new-password" required minLength={10} />
      </Field>
      <Field label={t('confirmPassword')} htmlFor="confirm">
        <PasswordInput id="confirm" name="confirm" autoComplete="new-password" required />
      </Field>
      <Button type="submit" size="lg" disabled={pending}>
        {t('changeTitle')}
      </Button>
    </form>
  );
}

export function ForgotForm() {
  const t = useTranslations('auth');
  const locale = useLocale();
  const [state, action, pending] = useActionState<FormState, FormData>(forgotAction, {});
  if (state.ok) return <Alert tone="success">{t('linkSent')}</Alert>;
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <Field label={t('identifier')} htmlFor="identifier">
        <Input id="identifier" name="identifier" required dir="ltr" className="text-start" />
      </Field>
      <Button type="submit" size="lg" disabled={pending}>
        {t('sendLink')}
      </Button>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const t = useTranslations('auth');
  const locale = useLocale();
  const [state, action, pending] = useActionState<FormState, FormData>(resetAction, {});
  if (state.ok)
    return (
      <div className="flex flex-col gap-4">
        <Alert tone="success">{t('resetDone')}</Alert>
        <Button asChild size="lg">
          <A href={`/${locale}/login`}>{t('backToLogin')}</A>
        </Button>
      </div>
    );
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <PasswordErrors errors={state.errors} />
      <Field label={t('newPassword')} htmlFor="next" help={t('policy')}>
        <PasswordInput meter id="next" name="next" autoComplete="new-password" required minLength={10} />
      </Field>
      <Field label={t('confirmPassword')} htmlFor="confirm">
        <PasswordInput id="confirm" name="confirm" autoComplete="new-password" required />
      </Field>
      <Button type="submit" size="lg" disabled={pending}>
        {t('resetTitle')}
      </Button>
    </form>
  );
}

export function TwoFactorForm() {
  const t = useTranslations('auth');
  const locale = useLocale();
  const [state, action, pending] = useActionState<FormState, FormData>(twoFactorAction, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      {state.error ? <Alert>{t(`errors.${state.error}`, { minutes: 15 })}</Alert> : null}
      <Field label={t('code')} htmlFor="code">
        <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" required dir="ltr" className="text-center tracking-[0.3em] text-h3" autoFocus />
      </Field>
      <Button type="submit" size="lg" disabled={pending}>
        {t('verify')}
      </Button>
    </form>
  );
}

export function EnrollTotpForm({ next }: { next: string }) {
  const t = useTranslations('auth');
  const locale = useLocale();
  const [state, action, pending] = useActionState<FormState, FormData>(enrollTotpAction, {});
  if (state.ok && state.recoveryCodes)
    return (
      <div className="flex flex-col gap-4">
        <h2 className="text-h3 font-semibold">{t('recoveryTitle')}</h2>
        <p className="text-muted">{t('recoveryBody')}</p>
        <ul dir="ltr" className="grid grid-cols-2 gap-2 font-mono text-small bg-surface border border-border rounded-[12px] p-4">
          {state.recoveryCodes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <Button asChild size="lg">
          <A href={next}>{t('continue')}</A>
        </Button>
      </div>
    );
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      {state.error ? <Alert>{t('errors.invalid')}</Alert> : null}
      <Field label={t('code')} htmlFor="code">
        <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" required dir="ltr" className="text-center tracking-[0.3em] text-h3" />
      </Field>
      <Button type="submit" size="lg" disabled={pending}>
        {t('verify')}
      </Button>
    </form>
  );
}
