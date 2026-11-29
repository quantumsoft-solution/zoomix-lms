/**
 * TenantCtx — passed to every service (docs/15 §4 layer 1). No Next.js imports: usable from jobs & tests.
 */
import { tenantDb, tenantTx, type TenantDb, type Tx } from './db/prisma';
import type { SessionUser } from './auth/permissions';

export interface RequestMeta {
  requestId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}

export interface TenantCtx<U extends SessionUser | null = SessionUser | null> {
  academyId: string;
  db: TenantDb;
  tx: <T>(fn: (tx: Tx) => Promise<T>, opts?: { timeout?: number }) => Promise<T>;
  user: U;
  meta: RequestMeta;
}

export type UserCtx = TenantCtx<SessionUser>;

export function makeCtx<U extends SessionUser | null>(academyId: string, user: U, meta: RequestMeta = {}): TenantCtx<U> {
  if (user && user.academyId !== academyId) throw new Error('ctx: user does not belong to this academy');
  return {
    academyId,
    db: tenantDb(academyId),
    tx: (fn, opts) => tenantTx(academyId, fn, opts),
    user,
    meta,
  };
}
