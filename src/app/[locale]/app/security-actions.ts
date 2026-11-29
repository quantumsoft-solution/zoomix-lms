'use server';
import { z } from 'zod';
import { getSession, readSessionCookie, requestMeta, setSessionCookie } from '@/server/auth/session';
import { requireTenant } from '@/server/tenancy/context';
import { listSessions, revokeUserSessions, stepUp } from '@/server/services/auth';
import { tenantTx } from '@/server/db/prisma';
import { audit } from '@/server/audit/audit';
import { sha256 } from '@/server/auth/tokens';

const stepUpSchema = z.object({ password: z.string().min(1).max(200), code: z.string().trim().max(20).optional() });

/** Step-up re-authentication (docs/12 §2.6). Rotates the session cookie on success. */
export async function stepUpAction(raw: z.input<typeof stepUpSchema>): Promise<{ ok: boolean }> {
  const parsed = stepUpSchema.safeParse(raw);
  if (!parsed.success) return { ok: false };
  const tenant = await requireTenant();
  const s = await getSession();
  if (!s || s.twoFactorPending) return { ok: false };
  const r = await stepUp(tenant.id, s.sessionId, s.user.id, parsed.data.password, parsed.data.code || null, await requestMeta());
  if (!r.ok || !r.token) return { ok: false };
  await setSessionCookie(r.token);
  return { ok: true };
}

export async function mySessionsAction() {
  const tenant = await requireTenant();
  const s = await getSession();
  if (!s) return [];
  const rows = await listSessions(tenant.id, s.user.id);
  return rows.map((r) => ({ ...r, current: r.id === s.sessionId, ip: r.ip?.replace(/\.\d+$/, '.x') ?? null, id: r.id.slice(0, 8) }));
}

/** "Log out all other devices" (docs/12 §2.5). */
export async function logoutOtherDevicesAction(): Promise<{ ok: boolean }> {
  const tenant = await requireTenant();
  const s = await getSession();
  if (!s) return { ok: false };
  const token = await readSessionCookie();
  await tenantTx(tenant.id, async (tx) => {
    await revokeUserSessions(tx, s.user.id, token ? sha256(token) : undefined);
    await audit(tx, { actor: s.user, module: 'auth', action: 'sessions.revoke_others', entityType: 'User', entityId: s.user.id, meta: await requestMeta() });
  });
  return { ok: true };
}
