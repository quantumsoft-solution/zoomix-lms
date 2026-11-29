import { redirect } from 'next/navigation';
import { requireTenant } from '@/server/tenancy/context';
import { redeemImpersonation } from '@/server/platform/support';
import { requestMeta, setSessionCookie } from '@/server/auth/session';
import { limit } from '@/server/security/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * Support-session entry (docs/15 §5): exchanges a single-use, 2-minute code minted by the platform console after
 * TOTP step-up for a time-limited session flagged with the impersonator. Unauthenticated by design (the code is
 * the credential); rate-limited per IP; no code → 404.
 */
export async function GET(req: Request) {
  const tenant = await requireTenant();
  const meta = await requestMeta();
  if ((await limit(tenant.id, 'impersonate', meta.ip ?? 'ip')).limited) return new Response('Too many requests', { status: 429 });
  const url = new URL(req.url);
  const locale = url.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  const r = await redeemImpersonation(tenant.id, url.searchParams.get('code') ?? '', meta);
  if (!r) return new Response('Not found', { status: 404, headers: { 'Referrer-Policy': 'no-referrer' } });
  await setSessionCookie(r.token);
  redirect(`/${locale}/app`);
}
