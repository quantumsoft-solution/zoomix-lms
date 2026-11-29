'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { THEME_COOKIE } from '@/server/auth/constants';
import { logout } from '@/server/services/auth';
import { clearSessionCookie, getSession, readSessionCookie } from '@/server/auth/session';
import { requireTenant } from '@/server/tenancy/context';
import { BRANCH_FILTER_COOKIE } from '@/server/branch-filter';
import { tenantDb } from '@/server/db/prisma';

const loc = z.enum(['ar', 'en']);

export async function logoutAction(locale: string) {
  const l = loc.parse(locale);
  const tenant = await requireTenant();
  await logout(tenant.id, await readSessionCookie());
  await clearSessionCookie();
  redirect(`/${l}/login`);
}

export async function setThemeAction(theme: 'light' | 'dark') {
  await requireTenant();
  const v = z.enum(['light', 'dark']).parse(theme);
  (await cookies()).set(THEME_COOKIE, v, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' });
  revalidatePath('/', 'layout');
}

export async function setBranchFilterAction(branchId: string) {
  const id = z.string().max(40).parse(branchId);
  const s = await getSession();
  if (!s) return;
  const jar = await cookies();
  if (id === 'ALL') jar.delete(BRANCH_FILTER_COOKIE);
  else {
    // only accept a branch of the current academy (RLS also guarantees this)
    const b = await tenantDb(s.user.academyId).branch.findFirst({ where: { id, academyId: s.user.academyId }, select: { id: true } });
    if (!b) return;
    jar.set(BRANCH_FILTER_COOKIE, id, { path: '/', sameSite: 'lax', maxAge: 60 * 60 * 24 * 30, httpOnly: true });
  }
  revalidatePath('/', 'layout');
}

export async function setLocalePreferenceAction(locale: 'ar' | 'en') {
  const l = loc.parse(locale);
  const s = await getSession();
  if (s) await tenantDb(s.user.academyId).user.update({ where: { id: s.user.id }, data: { locale: l } });
}

/** "End now" on the support-session banner (docs/15 §5). */
export async function endSupportAction(locale: string) {
  const l = loc.parse(locale);
  const tenant = await requireTenant();
  const s = await getSession();
  if (s?.user.impersonationGrantId) {
    const { endImpersonation } = await import('@/server/platform/support');
    await endImpersonation(tenant.id, s.user.impersonationGrantId);
  }
  await clearSessionCookie();
  redirect(`/${l}/login`);
}
