import type { Tx } from '../db/prisma';

/**
 * Gapless per-academy sequences using row locks (docs/14 §1). Must run inside the caller's transaction so a
 * rollback releases the number. SELECT … FOR UPDATE serializes concurrent issuers.
 */
export async function nextStudentCode(tx: Tx, academyId: string, year: number): Promise<string> {
  await tx.$executeRaw`INSERT INTO "StudentCodeSequence" ("academyId", "year", "last") VALUES (${academyId}, ${year}, 0) ON CONFLICT DO NOTHING`;
  const rows = await tx.$queryRaw<{ last: number }[]>`SELECT "last" FROM "StudentCodeSequence" WHERE "academyId" = ${academyId} AND "year" = ${year} FOR UPDATE`;
  const next = Number(rows[0].last) + 1;
  await tx.$executeRaw`UPDATE "StudentCodeSequence" SET "last" = ${next} WHERE "academyId" = ${academyId} AND "year" = ${year}`;
  return `ZMX-S-${year}-${String(next).padStart(5, '0')}`;
}
