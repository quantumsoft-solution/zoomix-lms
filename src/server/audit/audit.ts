import type { Prisma } from '@prisma/client';
import type { Db } from '../db/prisma';
import type { Module, SessionUser } from '../auth/permissions';
import type { RequestMeta } from '../ctx';

export interface AuditInput {
  actor: (Pick<SessionUser, 'id' | 'role'> & { impersonatorId?: string | null }) | null;
  module: Module | 'auth';
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
  meta?: RequestMeta;
}

const SECRET_KEYS = /^(passwordHash|password|token|totpSecretEnc|codeHash|codeHmac|nationalIdEnc|secret)$/;

function clean(v: unknown): Prisma.InputJsonValue | undefined {
  if (v === undefined || v === null) return undefined;
  return JSON.parse(
    JSON.stringify(v, (k, val) => (SECRET_KEYS.test(k) ? '[redacted]' : typeof val === 'bigint' ? val.toString() : val)),
  );
}

/**
 * Append-only audit entry. Pass the tenant transaction so it commits atomically with the change.
 * academyId comes from the DB default (tenant context); RLS rejects a mismatch.
 */
export async function audit(db: Db, input: AuditInput) {
  return db.auditLog.create({
    data: {
      actorId: input.actor?.id ?? null,
      actorRole: input.actor?.role === undefined ? null : (input.actor.role as Prisma.AuditLogCreateInput['actorRole']),
      impersonatorId: input.actor?.impersonatorId ?? null,
      module: input.module,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      before: clean(input.before),
      after: clean(input.after),
      reason: input.reason ?? null,
      ip: input.meta?.ip ?? null,
      userAgent: input.meta?.userAgent?.slice(0, 300) ?? null,
      requestId: input.meta?.requestId ?? null,
    },
  });
}

/** Only keys that changed (for compact before/after). */
export function diff<T extends Record<string, unknown>>(before: T, after: Partial<T>) {
  const b: Record<string, unknown> = {};
  const a: Record<string, unknown> = {};
  for (const k of Object.keys(after)) {
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) {
      b[k] = before[k];
      a[k] = after[k];
    }
  }
  return { before: b, after: a, changed: Object.keys(a).length > 0 };
}
