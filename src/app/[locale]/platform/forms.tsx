'use client';
import * as React from 'react';
import { useActionState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { PasswordInput } from '@/components/ui/password-input';
import { Field, Input, Textarea } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { createAcademyAction, inviteAdminAction, platform2faAction, platformLoginAction, requestExportAction, setStatusAction, startSupportAction, updatePlanAction, endSupportFromConsoleAction, scheduleMaintenanceAction, cancelMaintenanceAction } from './actions';

export function PlatformLoginForm() {
  const t = useTranslations('auth');
  const locale = useLocale();
  const [s, action, pending] = useActionState(platformLoginAction, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      {s.error ? <p role="alert" className="bg-danger-bg text-danger rounded-[10px] px-3.5 py-2.5 font-medium">{t(`errors.${s.error}`, { minutes: 15 })}</p> : null}
      <Field label={t('identifier')} htmlFor="email"><Input id="email" name="email" type="email" dir="ltr" required autoComplete="username" /></Field>
      <Field label={t('password')} htmlFor="password"><PasswordInput id="password" name="password" required autoComplete="current-password" /></Field>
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

export function SupportForm({ academyId, admins }: { academyId: string; admins: { id: string; label: string }[] }) {
  const t = useTranslations();
  const locale = useLocale();
  const { run, pending } = useRun();
  const [link, setLink] = React.useState<string | null>(null);
  if (!admins.length) return <p className="text-muted">{t('platform.support.noAdmins')}</p>;
  return (
    <form
      className="grid grid-cols-1 gap-3 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const r = await run(startSupportAction({ academyId, targetUserId: fd.get('target'), reason: fd.get('reason'), minutes: num(fd, 'minutes'), code: fd.get('code'), locale }), t('platform.support.started'));
        if (r.ok) setLink((r.data as { url: string }).url);
      }}
    >
      <Field label={t('platform.support.target')} htmlFor="sp-target"><select id="sp-target" name="target" className="h-10 rounded-md border border-border-strong bg-surface px-3">{admins.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select></Field>
      <Field label={t('platform.support.minutes')} htmlFor="sp-min"><Input id="sp-min" name="minutes" type="number" min={5} max={60} defaultValue={30} dir="ltr" /></Field>
      <Field label={t('common.reason')} htmlFor="sp-reason" required className="sm:col-span-2"><Textarea id="sp-reason" name="reason" required minLength={10} className="min-h-14" /></Field>
      <Field label={t('platform.confirmCode')} htmlFor="sp-code" required><Input id="sp-code" name="code" inputMode="numeric" dir="ltr" maxLength={6} required /></Field>
      <div className="flex items-end"><Button type="submit" variant="danger" disabled={pending}>{t('platform.support.start')}</Button></div>
      {link ? <a href={link} target="_blank" rel="noopener noreferrer" className="sm:col-span-2 text-primary-600 font-semibold underline">{t('platform.support.open')}</a> : null}
    </form>
  );
}

export function ExportForm({ academyId }: { academyId: string }) {
  const t = useTranslations();
  const { run, pending } = useRun();
  const [code, setCode] = React.useState('');
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Field label={t('platform.confirmCode')} htmlFor="ex-code"><Input id="ex-code" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" dir="ltr" maxLength={6} /></Field>
      <Button disabled={pending || code.length !== 6} onClick={() => run(requestExportAction({ academyId, code }), t('platform.export.requested'))}>{t('platform.export.request')}</Button>
      <p className="text-caption text-muted basis-full">{t('platform.export.note')}</p>
    </div>
  );
}

export function OpenSupportSessions({ grants }: { grants: { id: string; expiresAt: string }[] }) {
  const t = useTranslations();
  const { run, pending } = useRun();
  if (!grants.length) return null;
  return (
    <ul className="flex flex-col gap-2 mb-3">
      {grants.map((g) => (
        <li key={g.id} className="flex items-center gap-3 bg-danger-bg text-danger rounded-md px-3 py-2 text-small font-medium">
          <span className="flex-1">{t('platform.support.active', { time: new Date(g.expiresAt).toLocaleTimeString() })}</span>
          <Button size="sm" variant="danger" disabled={pending} onClick={() => run(endSupportFromConsoleAction({ grantId: g.id }), t('platform.support.ended'))}>{t('shell.endSupport')}</Button>
        </li>
      ))}
    </ul>
  );
}

export function MaintenanceForm({ academies }: { academies: { id: string; name: string }[] }) {
  const t = useTranslations();
  const { run, pending } = useRun();
  const router = useRouter();
  return (
    <form
      className="grid grid-cols-1 gap-3 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const r = await run(scheduleMaintenanceAction({ academyId: String(fd.get('academyId') ?? ''), startsAt: String(fd.get('startsAt')), endsAt: String(fd.get('endsAt')), messageAr: String(fd.get('messageAr')), messageEn: String(fd.get('messageEn')), readOnly: fd.get('readOnly') === 'on' }), t('platform.updated'));
        if (r.ok) {
          (e.target as HTMLFormElement).reset();
          router.refresh();
        }
      }}
    >
      <Field label={t('platform.mw.scope')} htmlFor="mw-scope">
        <select id="mw-scope" name="academyId" className="h-10 rounded-md border border-border-strong bg-surface px-3">
          <option value="">{t('platform.mw.all')}</option>
          {academies.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </Field>
      <label className="flex items-center gap-2 self-end h-10"><input type="checkbox" name="readOnly" defaultChecked className="size-4 accent-[var(--primary-600)]" />{t('platform.mw.readOnly')}</label>
      <Field label={t('platform.mw.starts')} htmlFor="mw-s"><Input id="mw-s" name="startsAt" type="datetime-local" required /></Field>
      <Field label={t('platform.mw.ends')} htmlFor="mw-e"><Input id="mw-e" name="endsAt" type="datetime-local" required /></Field>
      <Field label={t('common.nameAr')} htmlFor="mw-ar"><Input id="mw-ar" name="messageAr" required defaultValue="صيانة مجدولة للنظام" /></Field>
      <Field label={t('common.nameEn')} htmlFor="mw-en"><Input id="mw-en" name="messageEn" dir="ltr" required defaultValue="Scheduled system maintenance" /></Field>
      <div><Button type="submit" disabled={pending}>{t('platform.mw.schedule')}</Button></div>
    </form>
  );
}

export function CancelMaintenanceButton({ id }: { id: string }) {
  const t = useTranslations();
  const { run, pending } = useRun();
  const router = useRouter();
  return <Button size="sm" variant="secondary" disabled={pending} onClick={async () => { if ((await run(cancelMaintenanceAction({ id }), t('platform.updated'))).ok) router.refresh(); }}>{t('platform.mw.cancel')}</Button>;
}
