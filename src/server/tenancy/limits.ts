import { rootPrisma } from '../db/prisma';
import { PlanLimitError } from '../core/errors';
import type { Db } from '../db/prisma';

/** Plan limits live on the platform Academy row (docs/15 §6). */
export async function academyLimits(academyId: string) {
  return rootPrisma.academy.findUniqueOrThrow({ where: { id: academyId }, select: { maxStudents: true, maxBranches: true, storageQuotaMb: true } });
}

export async function assertStudentCapacity(db: Db, academyId: string, adding = 1) {
  const { maxStudents } = await academyLimits(academyId);
  const n = await db.user.count({ where: { academyId, role: 'STUDENT', deletedAt: null, isActive: true } });
  if (n + adding > maxStudents) throw new PlanLimitError('students', maxStudents);
}

export async function assertBranchCapacity(db: Db, academyId: string) {
  const { maxBranches } = await academyLimits(academyId);
  const n = await db.branch.count({ where: { academyId, isActive: true } });
  if (n + 1 > maxBranches) throw new PlanLimitError('branches', maxBranches);
}
