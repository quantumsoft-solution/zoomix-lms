import { ConflictError } from './errors';

/**
 * Optimistic concurrency (docs/14 §1). `delegate` is a Prisma model delegate with a `version` column.
 * Updates only if the version still matches; otherwise throws ConflictError with the current row.
 */
export async function updateVersioned<T>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  delegate: { updateMany: (a: any) => Promise<{ count: number }>; findFirst: (a: any) => Promise<T | null> },
  where: Record<string, unknown>,
  expectedVersion: number,
  data: Record<string, unknown>,
): Promise<void> {
  const res = await delegate.updateMany({ where: { ...where, version: expectedVersion }, data: { ...data, version: { increment: 1 } } });
  if (res.count === 1) return;
  const current = await delegate.findFirst({ where });
  throw new ConflictError(current ?? undefined);
}
