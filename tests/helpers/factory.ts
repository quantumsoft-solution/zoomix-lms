import { rootPrisma, tenantDb, tenantTx } from '@/server/db/prisma';
import { hashPassword } from '@/server/auth/password';
import type { Role } from '@prisma/client';
import type { SessionUser } from '@/server/auth/permissions';

let seq = 0;
const uid = () => `${Date.now().toString(36)}${(seq++).toString(36)}`;
let cachedHash: string | null = null;
export const TEST_PASSWORD = 'Zoomix@2026';
async function pw() {
  return (cachedHash ??= await hashPassword(TEST_PASSWORD));
}

export async function createAcademy(slug = `t${uid()}`) {
  return rootPrisma.academy.create({ data: { slug, nameAr: `أكاديمية ${slug}`, nameEn: `Academy ${slug}`, status: 'ACTIVE' } });
}

export async function createBranch(academyId: string, code = `B${uid().slice(-4).toUpperCase()}`) {
  return tenantDb(academyId).branch.create({ data: { code, nameAr: `فرع ${code}`, nameEn: `Branch ${code}` } });
}

export async function createUser(
  academyId: string,
  role: Role,
  opts: { branchId?: string; email?: string; phone?: string; supervisesAll?: boolean; mustChangePassword?: boolean; isDemo?: boolean } = {},
) {
  const id = uid();
  return tenantTx(academyId, async (tx) => {
    const u = await tx.user.create({
      data: {
        role,
        email: opts.email ?? `${role.toLowerCase()}-${id}@test.local`,
        phone: opts.phone ?? `010${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`,
        passwordHash: await pw(),
        branchId: opts.branchId,
        supervisesAll: opts.supervisesAll ?? false,
        mustChangePassword: opts.mustChangePassword ?? false,
        isDemo: opts.isDemo ?? false,
      },
    });
    if (role === 'STUDENT') {
      const branchId = opts.branchId ?? (await tx.branch.findFirstOrThrow({})).id;
      await tx.studentProfile.create({ data: { userId: u.id, studentCode: `S-${id}`, nameAr: 'طالب', nameEn: 'Student', homeBranchId: branchId } });
    } else if (role === 'INSTRUCTOR') {
      await tx.instructorProfile.create({ data: { userId: u.id, nameAr: 'مدرب', nameEn: 'Instructor' } });
    } else {
      await tx.staffProfile.create({ data: { userId: u.id, nameAr: 'موظف', nameEn: 'Staff' } });
    }
    return u;
  });
}

export async function sessionUserOf(academyId: string, userId: string): Promise<SessionUser> {
  const u = await tenantDb(academyId).user.findFirstOrThrow({ where: { id: userId }, include: { studentProfile: true } });
  return {
    id: u.id,
    academyId: u.academyId,
    role: u.role,
    branchId: u.branchId,
    supervisesAll: u.supervisesAll,
    studentId: u.studentProfile?.id ?? null,
    nameAr: 'x',
    nameEn: 'x',
    locale: 'ar',
  };
}
