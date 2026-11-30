'use client';
import { A } from '@/components/ui/a';
import { useActionState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input, PhoneInput, Select } from '@/components/ui/input';
import { publicRequestAction } from './actions';

export function PublicRegisterForm({ programs, branches }: { programs: { id: string; label: string }[]; branches: { id: string; label: string }[] }) {
  const t = useTranslations();
  const locale = useLocale();
  const [s, action, pending] = useActionState(publicRequestAction, {});
  if (s.ok)
    return (
      <div className="flex flex-col items-center text-center gap-3 py-8">
        <CheckCircle2 className="size-12 text-success" />
        <p className="text-h3 font-semibold">{t('pub.thanks')}</p>
      </div>
    );
  return (
    <form action={action} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {s.error ? <p role="alert" className="sm:col-span-2 bg-danger-bg text-danger rounded-[10px] px-3.5 py-2.5">{t(`errors.${s.error}` as never)}</p> : null}
      <Field label={t('pub.name')} htmlFor="name" required className="sm:col-span-2"><Input id="name" name="name" required minLength={2} autoComplete="name" /></Field>
      <Field label={t('common.phone')} htmlFor="phone" required><PhoneInput id="phone" name="phone" required autoComplete="tel" /></Field>
      <Field label={t('common.email')} htmlFor="email"><Input id="email" name="email" type="email" dir="ltr" autoComplete="email" /></Field>
      <Field label={t('reg.program')} htmlFor="programId" required><Select id="programId" name="programId">{programs.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</Select></Field>
      <Field label={t('shell.branch')} htmlFor="preferredBranchId" required><Select id="preferredBranchId" name="preferredBranchId">{branches.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</Select></Field>
      <Field label={t('groups.wizard.mode')} htmlFor="preferredMode">
        <Select id="preferredMode" name="preferredMode" defaultValue=""><option value="">{t('pub.anyMode')}</option>{(['IN_PERSON', 'ONLINE', 'HYBRID'] as const).map((m) => <option key={m} value={m}>{t(`mode.${m}`)}</option>)}</Select>
      </Field>
      <Field label={t('pub.preferredTime')} htmlFor="preferredTime"><Input id="preferredTime" name="preferredTime" /></Field>
      {/* honeypot: hidden from humans, bots fill it (M4 AC) */}
      <div aria-hidden className="absolute -start-[9999px] w-px h-px overflow-hidden"><label htmlFor="website">{t('common.optional')}</label><input id="website" name="website" tabIndex={-1} autoComplete="off" /></div>
      <label className="sm:col-span-2 flex items-start gap-2 text-small">
        <input type="checkbox" name="consent" required className="size-4 mt-0.5 accent-[var(--primary-600)]" />
        <span>{t('privacy.consentPublic')} <A href={`/${locale}/privacy`} target="_blank" className="text-primary-600 font-medium">{t('privacy.readNotice')}</A></span>
      </label>
      <div className="sm:col-span-2"><Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto">{t('pub.submit')}</Button></div>
    </form>
  );
}
