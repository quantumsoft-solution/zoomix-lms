'use server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import {
  changePassword,
  confirmTotpEnrollment,
  login,
  requestPasswordReset,
  resetPassword,
  verifySecondFactor,
} from '@/server/services/auth';
import { clearSessionCookie, getSession, requestMeta, setSessionCookie } from '@/server/auth/session';
import { requireTenant } from '@/server/tenancy/context';
import { ROLE_BASE } from '@/lib/nav';
import { notify } from '@/server/services/notifications';
import { tenantDb } from '@/server/db/prisma';
import { env } from '@/server/env';
import { afterActionDrain } from '@/server/jobs/drain';

export interface FormState {
  error?: string;
  errors?: string[];
  minutes?: number;
  ok?: boolean;
  recoveryCodes?: string[];
}

const locale = z.enum(['ar', 'en']);
const loginSchema = z.object({ identifier: z.string().trim().min(3).max(200), password: z.string().min(1).max(128), locale, next: z.string().max(300).optional() });
// eslint-disable-next-line security/detect-unsafe-regex -- linear: no nested quantifiers, bounded input (reviewed Phase 6)
const safeNext = (next: string | undefined) => (next && /^\/(ar|en)\/app(\/[\w\-/]*)?$/.test(next) ? next : null);

export async function loginAction(_: FormState, fd: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: 'invalid' };
  const { identifier, password, locale: loc, next } = parsed.data;
  const tenant = await requireTenant();
  if (tenant.status === 'SUSPENDED') redirect(`/${loc}/suspended`);
  const res = await login(tenant.id, identifier, password, await requestMeta());
  if (!res.ok) {
    return { error: res.error, minutes: res.lockedUntil ? Math.ceil((res.lockedUntil.getTime() - Date.now()) / 60000) : undefined };
  }
  await setSessionCookie(res.token);
  if (res.next === 'totp' || res.next === 'enrollTotp') redirect(`/${loc}/two-factor`);
  if (res.next === 'changePassword') redirect(`/${loc}/change-password`);
  redirect(safeNext(next) ?? `/${loc}/app/${ROLE_BASE[res.user.role]}`);
}

const codeSchema = z.object({ code: z.string().trim().min(6).max(20), locale });

export async function twoFactorAction(_: FormState, fd: FormData): Promise<FormState> {
  const parsed = codeSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: 'invalid' };
  const s = await getSession();
  if (!s) redirect(`/${parsed.data.locale}/login`);
  const tenant = await requireTenant();
  const r = await verifySecondFactor(tenant.id, s.sessionId, s.user.id, parsed.data.code, await requestMeta());
  if (!r.ok) return { error: r.error };
  await setSessionCookie(r.token);
  redirect(s.user.mustChangePassword ? `/${parsed.data.locale}/change-password` : `/${parsed.data.locale}/app/${ROLE_BASE[s.user.role]}`);
}

export async function enrollTotpAction(_: FormState, fd: FormData): Promise<FormState> {
  const parsed = codeSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: 'invalid' };
  const s = await getSession();
  if (!s) redirect(`/${parsed.data.locale}/login`);
  const tenant = await requireTenant();
  const r = await confirmTotpEnrollment(tenant.id, s.sessionId, s.user.id, parsed.data.code, await requestMeta());
  if (!r.ok || !r.token) return { error: 'invalid' };
  await setSessionCookie(r.token);
  return { ok: true, recoveryCodes: r.recoveryCodes };
}

const changeSchema = z.object({ current: z.string().min(1).max(200), next: z.string().min(1).max(128), confirm: z.string().max(128), locale });

export async function changePasswordAction(_: FormState, fd: FormData): Promise<FormState> {
  const parsed = changeSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { errors: ['tooShort'] };
  const { current, next, confirm, locale: loc } = parsed.data;
  const s = await getSession();
  if (!s || s.twoFactorPending) redirect(`/${loc}/login`);
  if (next !== confirm) return { errors: ['mismatch'] };
  const tenant = await requireTenant();
  const res = await changePassword(tenant.id, s.sessionId, s.user.id, current, next, await requestMeta());
  if (!res.ok) return { errors: res.errors };
  redirect(`/${loc}/app/${ROLE_BASE[s.user.role]}`);
}

const forgotSchema = z.object({ identifier: z.string().trim().min(3).max(200), locale });

export async function forgotAction(_: FormState, fd: FormData): Promise<FormState> {
  const parsed = forgotSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { ok: true };
  const tenant = await requireTenant();
  const meta = await requestMeta();
  const r = await requestPasswordReset(tenant.id, parsed.data.identifier, meta);
  if (r) {
    const link = `${env().APP_URL}/${parsed.data.locale}/reset-password?token=${r.token}`; // APP_URL includes the base path
    await notify(tenantDb(tenant.id), { userId: r.userId, type: 'password.reset', title: 'password.reset', channels: ['email'], data: { link } });
    await afterActionDrain(tenant.id);
  }
  return { ok: true }; // identical response whether or not the user exists
}

const resetSchema = z.object({ token: z.string().min(10).max(200), next: z.string().min(1).max(128), confirm: z.string().max(128) });

export async function resetAction(_: FormState, fd: FormData): Promise<FormState> {
  const parsed = resetSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { errors: ['tokenInvalid'] };
  if (parsed.data.next !== parsed.data.confirm) return { errors: ['mismatch'] };
  const tenant = await requireTenant();
  const res = await resetPassword(tenant.id, parsed.data.token, parsed.data.next, await requestMeta());
  if (!res.ok) return { errors: res.errors };
  await clearSessionCookie();
  return { ok: true };
}
