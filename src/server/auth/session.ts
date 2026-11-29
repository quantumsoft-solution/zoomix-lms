import 'server-only';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { resolveSession, type ResolvedSession } from '../services/auth';
import { SESSION_COOKIE } from './constants';
import { can, hasModule, type Action, type Module } from './permissions';
import { requireTenant } from '../tenancy/context';
import { makeCtx, type RequestMeta, type UserCtx } from '../ctx';

export const getSession = cache(async (): Promise<ResolvedSession | null> => {
  const tenant = await requireTenant();
  return resolveSession(tenant.id, await readSessionCookie());
});

export type AppUser = ResolvedSession['user'];

/**
 * Pages: tenant → session → 2FA → forced password change. Returns the user and a tenant-bound ctx.
 * Deny by default (docs/12 AC-1).
 */
export const requireUserCtx = cache(async (locale: string, opts: { allowPasswordChange?: boolean; allowPending2fa?: boolean } = {}) => {
  const tenant = await requireTenant();
  if (tenant.status === 'SUSPENDED') redirect(`/${locale}/suspended`);
  const s = await getSession();
  if (!s) redirect(`/${locale}/login`);
  if (s.twoFactorPending && !opts.allowPending2fa) redirect(`/${locale}/two-factor`);
  if (s.user.mustChangePassword && !opts.allowPasswordChange) redirect(`/${locale}/change-password`);
  const ctx: UserCtx = makeCtx(tenant.id, s.user, await requestMeta());
  // support sessions: every request is audited with the impersonator (docs/15 §5)
  if (s.user.impersonatorId) {
    const { audit } = await import('../audit/audit');
    await audit(ctx.db, { actor: s.user, module: 'users', action: 'support.request', entityType: 'Page', entityId: (await headers()).get('x-pathname')?.slice(0, 190) ?? '-', meta: ctx.meta }).catch(() => {});
  }
  return { user: s.user, ctx, session: s, tenant };
});

export async function requireUser(locale: string, opts: { allowPasswordChange?: boolean; allowPending2fa?: boolean } = {}): Promise<AppUser> {
  return (await requireUserCtx(locale, opts)).user;
}

/** Module guard for pages: no grant → 404 (D3). */
export async function requireModule(locale: string, module: Module, action: Action = 'view') {
  const r = await requireUserCtx(locale);
  if (!hasModule(r.user, module) || !can(r.user, module, action)) notFound();
  return r;
}

export async function requestMeta(): Promise<RequestMeta> {
  const h = await headers();
  return {
    requestId: h.get('x-request-id'),
    ip: h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? h.get('x-real-ip') ?? '127.0.0.1',
    userAgent: h.get('user-agent'),
  };
}

const cookieName = () => (process.env.NODE_ENV === 'production' ? `__Host-${SESSION_COOKIE}` : SESSION_COOKIE);

export async function readSessionCookie() {
  return (await cookies()).get(cookieName())?.value;
}

/** Host-only cookie (no Domain) so academy A's cookie is never sent to academy B (docs/15 §3). */
export async function setSessionCookie(token: string) {
  const jar = await cookies();
  jar.set(cookieName(), token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 12,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(cookieName());
}
