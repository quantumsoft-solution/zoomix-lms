'use client';
import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Field, Select, Textarea } from '@/components/ui/input';
import { useAction } from '@/components/forms/use-action';
import { adminReset2faAction, adminResetPasswordAction, changePrivilegesAction } from '@/app/[locale]/app/users-actions';

type Opt = { id: string; name: string };

export function UserAccessForm({
  user,
  branches,
  heads,
}: {
  user: { id: string; role: string; branchId: string | null; isActive: boolean; supervisesAll: boolean; supervisorId: string | null; isStudent: boolean };
  branches: Opt[];
  heads: Opt[];
}) {
  const t = useTranslations();
  const router = useRouter();
  const [role, setRole] = React.useState(user.role);
  const { run, pending } = useAction(changePrivilegesAction, { successMessage: t('users.detail.accessSaved') });
  const roles = user.isStudent ? ['STUDENT'] : ['ADMIN', 'MANAGER', 'HEAD_INSTRUCTOR', 'INSTRUCTOR', 'RECEPTIONIST'];
  return (
    <form
      className="grid grid-cols-1 gap-4 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const r = await run({
          id: user.id,
          role: role as never,
          branchId: (String(fd.get('branchId') ?? '') || null) as string | null,
          supervisorId: role === 'INSTRUCTOR' ? ((String(fd.get('supervisorId') ?? '') || null) as string | null) : undefined,
          supervisesAll: role === 'HEAD_INSTRUCTOR' ? fd.get('supervisesAll') === 'on' : undefined,
          isActive: fd.get('isActive') === 'on',
          reason: String(fd.get('reason') ?? ''),
        });
        if (r.ok) router.refresh();
      }}
    >
      <Field label={t('users.form.role')} htmlFor="role">
        <Select id="role" value={role} onChange={(e) => setRole(e.target.value)} disabled={user.isStudent}>
          {roles.map((r) => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}
        </Select>
      </Field>
      {!user.isStudent ? (
        <Field label={t('users.form.branch')} htmlFor="branchId" required={role === 'RECEPTIONIST'}>
          <Select id="branchId" name="branchId" defaultValue={user.branchId ?? ''}>
            <option value="">{t('common.none')}</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
        </Field>
      ) : null}
      {role === 'INSTRUCTOR' ? (
        <Field label={t('users.form.supervisor')} htmlFor="supervisorId">
          <Select id="supervisorId" name="supervisorId" defaultValue={user.supervisorId ?? ''}>
            <option value="">{t('users.form.allHeads')}</option>
            {heads.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </Select>
        </Field>
      ) : null}
      {role === 'HEAD_INSTRUCTOR' ? (
        <label className="flex items-center gap-2 h-10 self-end"><input type="checkbox" name="supervisesAll" defaultChecked={user.supervisesAll} className="size-4 accent-[var(--primary-600)]" />{t('users.detail.supervisesAll')}</label>
      ) : null}
      <label className="flex items-center gap-2 h-10 self-end"><input type="checkbox" name="isActive" defaultChecked={user.isActive} className="size-4 accent-[var(--primary-600)]" />{t('users.detail.active')}</label>
      <Field label={t('common.reason')} htmlFor="reason" required className="sm:col-span-2">
        <Textarea id="reason" name="reason" required minLength={3} placeholder={t('common.reasonPlaceholder')} />
      </Field>
      <p className="sm:col-span-2 text-caption text-muted">{t('users.detail.accessNote')}</p>
      <div className="sm:col-span-2 flex justify-end"><Button type="submit" disabled={pending}>{t('users.detail.saveAccess')}</Button></div>
    </form>
  );
}

export function UserSecurityActions({ userId }: { userId: string }) {
  const t = useTranslations();
  const locale = useLocale() as 'ar' | 'en';
  const [reason, setReason] = React.useState('');
  const pw = useAction(adminResetPasswordAction, { successMessage: t('users.detail.resetDone') });
  const tf = useAction(adminReset2faAction, { successMessage: t('users.detail.resetDone') });
  return (
    <div className="flex flex-col gap-3">
      <Field label={t('common.reason')} htmlFor="sec-reason" required>
        <Textarea id="sec-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('common.reasonPlaceholder')} className="min-h-16" />
      </Field>
      <div className="flex flex-wrap gap-2.5">
        <Button variant="secondary" disabled={pw.pending || reason.trim().length < 3} onClick={() => pw.run({ id: userId, reason, locale })}>{t('users.detail.resetPassword')}</Button>
        <Button variant="danger" disabled={tf.pending || reason.trim().length < 3} onClick={() => tf.run({ id: userId, reason, locale })}>{t('users.detail.reset2fa')}</Button>
      </div>
    </div>
  );
}
