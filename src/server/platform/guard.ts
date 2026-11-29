import 'server-only';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { classifyHost, hostConfig } from '../tenancy/resolve';
import { PLATFORM_COOKIE, resolvePlatformSession } from './auth';

export async function assertPlatformHost() {
  const h = await headers();
  if (classifyHost(h.get('host'), hostConfig()).kind !== 'platform') notFound();
}

export const getPlatformSession = cache(async () => {
  await assertPlatformHost();
  return resolvePlatformSession((await cookies()).get(PLATFORM_COOKIE)?.value);
});

export async function requirePlatform(locale: string) {
  const s = await getPlatformSession();
  if (!s) redirect(`/${locale}/platform/login`);
  if (s.twoFactorPending) redirect(`/${locale}/platform/two-factor`);
  return s;
}

export async function setPlatformCookie(token: string) {
  (await cookies()).set(PLATFORM_COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 8 * 3600 });
}
