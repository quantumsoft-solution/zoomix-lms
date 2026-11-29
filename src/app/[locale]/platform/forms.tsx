'use client';
import * as React from 'react';
import { useActionState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { createAcademyAction, inviteAdminAction, platform2faAction, platformLoginAction, setStatusAction, updatePlanAction } from './actions';

export function PlatformLoginForm() {
  const t = useTranslations('auth');
  const locale = useLocale();
  const [s, action, pending] = useActionState(platformLoginAction, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      {s.error ? <p role="alert" className="bg-danger-bg text-danger rounded-[10px] px-3.5 py-2.5 font-medium">{t(`errors.${s.error}`, { minutes: 15 })}</p> : null}
      <Field label={t('identifier')} htmlFor="email"><Input id="email" name="email" type="email" dir="ltr" required autoComplete="username" /></Field>
      <Field label={t('password')} htmlFor="password"><Input id="password" name="password" type="password" required autoComplete="current-password" /></Field>
      <Button type="submit" size="lg" disabled={pending}>{t('submit')}</Button>
    </form>
  );
}

export function Platform2faForm() {
  const t = useTranslations('auth');
  const locale = useLocale();
  const [s, action, pending] = useActionState(platform2faAction, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      {s.error ? <p role="alert" className="bg-danger-bg text-danger rounded-[10px] px-3.5 py-2.5 font-medium">{t('errors.invalid')}</p> : null}
      <Field label={t('code')} htmlFor="code"><Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" dir="ltr" required autoFocus className="text-center tracking-[0.3em] text-h3" /></Field>
      <Button type="submit" size="lg" disabled={pending}>{t('verify')}</Button>
    </form>
  );
}

function useRun() {
  const toast = useToast();
  const te = useTranslations('errors');
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const run = async (p: Promise<{ ok: boolean; error?: string; data?: unknown }>, ok: string) => {
    setPending(true);
    const r = await p;
    setPending(false);
    if (r.ok) {
      toast('success', ok);
      router.refresh();
    } else {
      const key = r.error ?? 'server';
      toast('danger', te.has(key) ? (te as unknown as (k: string, p: Record<string, string | number>) => string)(key, { count: 0, field: '', from: '', to: '', kind: '', limit: 0, ref: '' }) : te('server', { ref: '' }));
    }
    return r;
  };
  return { run, pending };
}

const num = (fd: FormData, k: string) => Number(fd.get(k));

export function CreateAcademyForm() {
  const t = useTranslations();
  const { run, pending } = useRun();
  return (
    <form
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const r = await run(createAcademyAction({ slug: fd.get('slug'), nameAr: fd.get('nameAr'), nameEn: fd.get('nameEn'), plan: fd.get('plan'), maxStudents: num(fd, 'maxStudents'), maxBranches: num(fd, 'maxBranches'), storageQuotaMb: num(fd, 'storage') }), t('platform.created'));
        if (r.ok) (e.target as HTMLFormElement).reset();
      }}
    >
      <Field label={t('platform.slug')} htmlFor="slug"><Input id="slug" name="slug" dir="ltr" required pattern="[a-z0-9-]+" /></Field>
      <Field label={t('common.nameAr')} htmlFor="nameAr"><Input id="nameAr" name="nameAr" required /></Field>
      <Field label={t('common.nameEn')} htmlFor="nameEn"><Input id="nameEn" name="nameEn" dir="ltr" required /></Field>
      <Field label={t('platform.plan')} htmlFor="plan"><Input id="plan" name="plan" defaultValue="standard" dir="ltr" /></Field>
      <Field label={t('platform.maxStudents')} htmlFor="ms"><Input id="ms" name="maxStudents" type="number" defaultValue={2000} /></Field>
      <Field label={t('platform.maxBranches')} htmlFor="mb"><Input id="mb" name="maxBranches" type="number" defaultValue={5} /></Field>
      <Field label={t('platform.storage')} htmlFor="st"><Input id="st" name="storage" type="number" defaultValue={20480} /></Field>
      <div className="flex items-end"><Button type="submit" disabled={pending}>{t('platform.newAcademy')}</Button></div>
    </form>
  );
}

export function PlanForm({ academyId, plan }: { academyId: string; plan: { plan: string; maxStudents: number; maxBranches: number; storageQuotaMb: number } }) {
  const t = useTranslations();
  const { run, pending } = useRun();
  return (
    <form
      className="grid grid-cols-1 gap-3 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        await run(updatePlanAction({ academyId, plan: fd.get('plan'), maxStudents: num(fd, 'maxStudents'), maxBranches: num(fd, 'maxBranches'), storageQuotaMb: num(fd, 'storage') }), t('platform.updated'));
      }}
    >
      <Field label={t('platform.plan')} htmlFor="p-plan"><Input id="p-plan" name="plan" defaultValue={plan.plan} dir="ltr" /></Field>
      <Field label={t('platform.maxStudents')} htmlFor="p-ms"><Input id="p-ms" name="maxStudents" type="number" defaultValue={plan.maxStudents} /></Field>
      <Field label={t('platform.maxBranches')} htmlFor="p-mb"><Input id="p-mb" name="maxBranches" type="number" defaultValue={plan.maxBranches} /></Field>
      <Field label={t('platform.storage')} htmlFor="p-st"><Input id="p-st" name="storage" type="number" defaultValue={plan.storageQuotaMb} /></Field>
      <div className="sm:col-span-2 flex justify-end"><Button type="submit" disabled={pending}>{t('platform.savePlan')}</Button></div>
    </form>
  );
}

export function StatusForm({ academyId, options }: { academyId: string; options: ('ACTIVE' | 'SUSPENDED' | 'PENDING_DELETION')[] }) {
  const t = useTranslations();
  const { run, pending } = useRun();
  const [reason, setReason] = React.useState('');
  const [code, setCode] = React.useState('');
  return (
    <div className="flex flex-col gap-3">
      <Field label={t('common.reason')} htmlFor="s-reason" required><Textarea id="s-reason" value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-14" /></Field>
      <Field label={t('platform.confirmCode')} htmlFor="s-code" required><Input id="s-code" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" dir="ltr" maxLength={6} /></Field>
      <div className="flex flex-wrap gap-2.5">
        {options.map((to) => (
          <Button key={to} size="sm" variant={to === 'ACTIVE' ? 'primary' : 'danger'} disabled={pending || reason.trim().length < 3 || code.length !== 6} onClick={() => run(setStatusAction({ academyId, to, reason, code }), t('platform.updated'))}>
            {t(`platform.actions.${to}`)}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function InviteAdminForm({ academyId }: { academyId: string }) {
  const t = useTranslations();
  const { run, pending } = useRun();
  return (
    <form
      className="grid grid-cols-1 gap-3 sm:grid-cols-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const r = await run(inviteAdminAction({ academyId, email: fd.get('email'), nameAr: fd.get('nameAr'), nameEn: fd.get('nameEn') }), t('platform.invited'));
        if (r.ok) (e.target as HTMLFormElement).reset();
      }}
    >
      <Field label={t('common.email')} htmlFor="i-email"><Input id="i-email" name="email" type="email" dir="ltr" required /></Field>
      <Field label={t('common.nameAr')} htmlFor="i-ar"><Input id="i-ar" name="nameAr" required /></Field>
      <Field label={t('common.nameEn')} htmlFor="i-en"><Input id="i-en" name="nameEn" dir="ltr" required /></Field>
      <div className="sm:col-span-3 flex justify-end"><Button type="submit" disabled={pending}>{t('platform.inviteAdmin')}</Button></div>
    </form>
  );
}
