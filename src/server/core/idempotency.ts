import { Prisma } from '@prisma/client';
import type { Tx } from '../db/prisma';
import { DomainError } from './errors';

/**
 * Idempotency keys (docs/14 §1). Run `fn` at most once per (academy, key). The key row is inserted first in
 * the same transaction, so a concurrent duplicate waits on the unique index and then returns the stored result.
 */
export async function withIdempotency<T>(tx: Tx, key: string | undefined | null, scope: string, fn: () => Promise<T>): Promise<T> {
  if (!key) return fn();
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(key)) throw new DomainError('validation');
  const existing = await tx.idempotencyKey.findFirst({ where: { key } });
  if (existing) {
    if (existing.scope !== scope) throw new DomainError('validation');
    return existing.result as T;
  }
  try {
    await tx.idempotencyKey.create({ data: { key, scope } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new DomainError('duplicateRequest', {}, 409);
    throw e;
  }
  const result = await fn();
  await tx.idempotencyKey.updateMany({ where: { key }, data: { result: (result ?? null) as Prisma.InputJsonValue } });
  return result;
}
