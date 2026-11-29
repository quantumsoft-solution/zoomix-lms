'use client';
import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Field, Input, PhoneInput, Select } from '@/components/ui/input';
import { useAction, useIdempotencyKey } from '@/components/forms/use-action';
import { createUserAction } from '@/app/[locale]/app/users-actions';

type Opt = { id: string; name: string };

export function UserCreateForm({
  roles,
  branches,
  heads,
  fixedBranch,
  doneBase,
  toDetail,
}: {
  roles: string[];
  branches: Opt[];
  heads: Opt[];
  fixedBranch?: Opt | null;
  doneBase: string;
  toDetail: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const idem = useIdempotencyKey();
  const [role, setRole] = React.useState(roles[0]);
  const [errors, setErrors] = React.useState<Record<string, string[]>>({});
  const { run, pending } = useAction(createUserAction, { successMessage: t('users.form.created') });
  const fe = (k: string) => (errors[k]?.[0] ? t.has(`users.fieldErrors.${errors[k][0]}`) ? t(`users.fieldErrors.${errors[k][0]}`) : t('users.fieldErrors.invalid') : undefined);

  return (
    <form
      className="grid grid-cols-1 gap-4 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const get = (k: string) => (String(fd.get(k) ?? '').trim() || undefined);
        const r = await run({
          role: role as never,
          nameAr: get('nameAr') ?? '',
          nameEn: get('nameEn') ?? '',
          email: get('email'),
          phone: get('phone'),
          branchId: fixedBranch?.id ?? get('branchId'),
          title: get('title'),
          birthDate: get('birthDate') as never,
          gender: get('gender') as never,
          nationalId: get('nationalId'),
          guardianName: get('guardianName'),
          guardianPhone: get('guardianPhone'),
          source: get('source'),
          supervisorId: get('supervisorId'),
          branchIds: fd.getAll('branchIds').map(String),
          idempotencyKey: idem.key,
          locale: locale as 'ar' | 'en',
        });
        if (r.ok) router.push(toDetail ? `${doneBase}/${r.data.id}` : doneBase);
        else setErrors(r.fieldErrors ?? {});
      }}
    >
      {roles.length > 1 ? (
        <Field label={t('users.form.role')} htmlFor="role" className="sm:col-span-2">
          <Select id="role" value={role} onChange={(e) => setRole(e.target.value)}>
            {roles.map((r) => (
              <option key={r} value={r}>{t(`roles.${r}`)}</option>
            ))}
          </Select>
        </Field>
      ) : null}
      <Field label={t('common.nameAr')} htmlFor="nameAr" required error={fe('nameAr')}>
        <Input id="nameAr" name="nameAr" required dir="rtl" aria-invalid={!!fe('nameAr')} />
      </Field>
      <Field label={t('common.nameEn')} htmlFor="nameEn" required error={fe('nameEn')}>
        <Input id="nameEn" name="nameEn" required dir="ltr" aria-invalid={!!fe('nameEn')} />
      </Field>
      <Field label={t('common.phone')} htmlFor="phone" error={fe('phone')}>
        <PhoneInput id="phone" name="phone" aria-invalid={!!fe('phone')} />
      </Field>
      <Field label={t('common.email')} htmlFor="email" error={fe('email')}>
        <Input id="email" name="email" type="email" dir="ltr" aria-invalid={!!fe('email')} />
      </Field>
      {role !== 'INSTRUCTOR' ? (
        fixedBranch ? (
          <Field label={t('users.form.homeBranch')}>
            <Input value={fixedBranch.name} readOnly disabled />
          </Field>
        ) : role === 'STUDENT' || role === 'RECEPTIONIST' || branches.length ? (
          <Field label={role === 'STUDENT' ? t('users.form.homeBranch') : t('users.form.branch')} htmlFor="branchId" required={role === 'STUDENT' || role === 'RECEPTIONIST'} error={fe('branchId')}>
            <Select id="branchId" name="branchId" defaultValue="">
              <option value="">{t('common.none')}</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          </Field>
        ) : null
      ) : null}
      {role === 'STUDENT' ? (
        <>
          <Field label={t('users.form.birthDate')} htmlFor="birthDate"><Input id="birthDate" name="birthDate" type="date" /></Field>
          <Field label={t('users.form.gender')} htmlFor="gender">
            <Select id="gender" name="gender" defaultValue=""><option value="">{t('common.none')}</option><option value="M">{t('users.form.male')}</option><option value="F">{t('users.form.female')}</option></Select>
          </Field>
          <Field label={t('users.form.nationalId')} htmlFor="nationalId" help={t('common.optional')} error={fe('nationalId')}>
            <Input id="nationalId" name="nationalId" inputMode="numeric" dir="ltr" maxLength={14} aria-invalid={!!fe('nationalId')} />
          </Field>
          <Field label={t('users.form.source')} htmlFor="source">
            <Select id="source" name="source" defaultValue="walk-in">
              {['walk-in', 'facebook', 'instagram', 'referral', 'website', 'other'].map((s) => <option key={s} value={s}>{t(`users.sources.${s}`)}</option>)}
            </Select>
          </Field>
          <Field label={t('users.form.guardianName')} htmlFor="guardianName"><Input id="guardianName" name="guardianName" /></Field>
          <Field label={t('users.form.guardianPhone')} htmlFor="guardianPhone" error={fe('guardianPhone')}><PhoneInput id="guardianPhone" name="guardianPhone" /></Field>
        </>
      ) : role === 'INSTRUCTOR' ? (
        <>
          <Field label={t('users.form.supervisor')} htmlFor="supervisorId">
            <Select id="supervisorId" name="supervisorId" defaultValue=""><option value="">{t('users.form.allHeads')}</option>{heads.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</Select>
          </Field>
          <fieldset className="sm:col-span-2">
            <legend className="text-small font-medium mb-1.5">{t('users.form.teachBranches')}</legend>
            <div className="flex flex-wrap gap-3">
              {branches.map((b) => (
                <label key={b.id} className="inline-flex items-center gap-2 h-10 px-3 border border-border-strong rounded-md cursor-pointer">
                  <input type="checkbox" name="branchIds" value={b.id} className="size-4 accent-[var(--primary-600)]" />{b.name}
                </label>
              ))}
            </div>
          </fieldset>
        </>
      ) : (
        <Field label={t('users.form.title')} htmlFor="title"><Input id="title" name="title" /></Field>
      )}
      {errors.email?.includes('contactRequired') ? <p role="alert" className="sm:col-span-2 text-danger text-small">{t('users.fieldErrors.contactRequired')}</p> : null}
      <p className="sm:col-span-2 text-caption text-muted">{t('users.form.inviteNote')}</p>
      <div className="sm:col-span-2 flex justify-end">
        <Button type="submit" disabled={pending}>{pending ? t('common.saving') : t('users.form.submit')}</Button>
      </div>
    </form>
  );
}
