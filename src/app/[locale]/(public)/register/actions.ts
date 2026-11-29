'use server';
import { requireTenant } from '@/server/tenancy/context';
import { requestMeta } from '@/server/auth/session';
import { submitPublicRequest } from '@/server/services/registration';

/** Public registration request (J-R2/J-S11): rate-limited per IP + honeypot (M4 AC). */
export async function publicRequestAction(_: unknown, fd: FormData): Promise<{ ok?: boolean; error?: string }> {
  const tenant = await requireTenant();
  const raw = Object.fromEntries(fd);
  const r = await submitPublicRequest(tenant.id, { ...raw, preferredMode: raw.preferredMode || undefined }, await requestMeta());
  // honeypot hits are reported as success so bots learn nothing
  if (!r.ok && typeof raw.website === 'string' && raw.website.length > 0) return { ok: true };
  return r.ok ? { ok: true } : { error: r.error };
}
