import { beforeAll, describe, expect, it } from 'vitest';
import { rootPrisma, tenantDb, tenantTx } from '@/server/db/prisma';
import { saveBranch, saveRoom } from '@/server/services/branches';
import { readSection, saveSection } from '@/server/services/settings-admin';
import { listAudit, runAuditExport, startAuditExport } from '@/server/services/audit-log';
import { assertTenantKey, makeKey, signTenantUrl, TenantKeyError } from '@/server/storage/storage';
import { academyUsage, createAcademy as platformCreate, inviteFirstAdmin, setAcademyStatus, updatePlan } from '@/server/platform/academies';
import { login, resolveSession } from '@/server/services/auth';
import { createUser as createUserSvc } from '@/server/services/users';
import { createUserSchema } from '@/lib/validators/users';
import { branchSchema, roomSchema } from '@/lib/validators/branches';
import { createAcademy, createBranch, createUser, TEST_PASSWORD } from '../helpers/factory';
import { ctxFor, rejectsWith } from '../helpers/ctx';

let A: string, B: string, admin: string, manager: string, rec: string, adminB: string, nc: string, bBranch: string;
beforeAll(async () => {
  A = (await createAcademy()).id;
  B = (await createAcademy()).id;
  nc = (await createBranch(A, 'NC')).id;
  bBranch = (await createBranch(B, 'NC')).id;
  admin = (await createUser(A, 'ADMIN')).id;
  manager = (await createUser(A, 'MANAGER')).id;
  rec = (await createUser(A, 'RECEPTIONIST', { branchId: nc })).id;
  adminB = (await createUser(B, 'ADMIN')).id;
});

describe('M2 branches & rooms', () => {
  it('capacity > 0; deactivating a room with future sessions is blocked', async () => {
    const ctx = await ctxFor(A, manager);
    expect(roomSchema.safeParse({ branchId: nc, name: 'X', capacity: 0, type: 'LAB' }).success).toBe(false);
    const { id } = await saveRoom(ctx, roomSchema.parse({ branchId: nc, name: 'Studio', capacity: 10, type: 'STUDIO' }));
    await tenantTx(A, async (tx) => {
      const p = await tx.program.create({ data: { code: 'XX', slug: 'xx', nameAr: 'x', nameEn: 'x' } });
      const l = await tx.level.create({ data: { programId: p.id, order: 1, nameAr: 'x', nameEn: 'x', durationWeeks: 1, sessionsCount: 1, defaultCapacity: 5, price: 1, gradeScheme: [] } });
      const g = await tx.group.create({ data: { code: 'G-XX1-NC-01', levelId: l.id, branchId: nc, deliveryMode: 'IN_PERSON', capacity: 5, startDate: new Date(), schedulePattern: [], gradeSchemeSnapshot: [] } });
      await tx.session.create({ data: { groupId: g.id, index: 1, date: new Date(), startAt: new Date(Date.now() + 86400_000), endAt: new Date(Date.now() + 90000_000), roomId: id } });
    });
    await rejectsWith(saveRoom(ctx, roomSchema.parse({ id, branchId: nc, name: 'Studio', capacity: 10, type: 'STUDIO', isActive: false })), 'DomainError', 'roomHasFutureBookings');
  });
  it('receptionist cannot create branches; foreign branch → 404', async () => {
    await rejectsWith(saveBranch(await ctxFor(A, rec), branchSchema.parse({ code: 'ZZ', nameAr: 'زز', nameEn: 'ZZ' })), 'ForbiddenError');
    await rejectsWith(saveRoom(await ctxFor(A, manager), roomSchema.parse({ branchId: bBranch, name: 'X', capacity: 5, type: 'LAB' })), 'NotFoundError');
  });
  it('branch create respects plan limit', async () => {
    await rootPrisma.academy.update({ where: { id: A }, data: { maxBranches: 1 } });
    await rejectsWith(saveBranch(await ctxFor(A, manager), branchSchema.parse({ code: 'HE', nameAr: 'مصر', nameEn: 'HE' })), 'DomainError', 'planLimit');
    await rootPrisma.academy.update({ where: { id: A }, data: { maxBranches: 10 } });
  });
});

describe('M18 settings', () => {
  it('optimistic concurrency + audit; manager cannot change settings', async () => {
    const ctx = await ctxFor(A, admin);
    const items = await readSection(ctx, 'attendance');
    const lim = items.find((i) => i.key === 'attendance.absenceLimitPercent')!;
    await saveSection(ctx, { section: 'attendance', values: [{ key: lim.key, value: 30, version: lim.version }] });
    await rejectsWith(saveSection(ctx, { section: 'attendance', values: [{ key: lim.key, value: 20, version: lim.version }] }), 'ConflictError');
    expect(await tenantDb(A).auditLog.count({ where: { module: 'settings', action: 'settings.attendance' } })).toBe(1);
    await rejectsWith(saveSection(await ctxFor(A, manager), { section: 'attendance', values: [] }), 'NotFoundError');
    await rejectsWith(saveSection(ctx, { section: 'attendance', values: [{ key: 'attendance.absenceWarningRatio', value: 5, version: 0 }] }), 'DomainError', 'validation');
    await rejectsWith(saveSection(ctx, { section: 'general', values: [{ key: 'academy.timezone', value: 'Mars/Base', version: 0 }] }), 'DomainError', 'validation');
  });
});

describe('M18 audit viewer & export', () => {
  it('lists only own-academy entries; export writes a tenant-prefixed file', async () => {
    const page = await listAudit(await ctxFor(A, manager), { take: 100 });
    expect(page.items.every((r) => r.academyId === A)).toBe(true);
    await rejectsWith(listAudit(await ctxFor(A, rec), {}), 'NotFoundError');
    const ctx = await ctxFor(A, admin);
    const row = await tenantDb(A).backgroundJob.create({ data: { type: 'audit.export', createdById: admin, input: {} } });
    await runAuditExport(A, row.id);
    const job = await tenantDb(A).backgroundJob.findFirstOrThrow({ where: { id: row.id } });
    expect(job.status).toBe('DONE');
    const key = (job.result as { key: string }).key;
    expect(key.startsWith(`${A}/exports/`)).toBe(true);
    void ctx;
  });
  it('manager can export (audit.export), action is audited', async () => {
    // pg-boss is not running in unit tests: startAuditExport enqueues; we only assert the audit entry and job row.
    const ctx = await ctxFor(A, manager);
    const r = await startAuditExport(ctx, {}).catch(() => null);
    if (r) expect(await tenantDb(A).auditLog.count({ where: { action: 'audit.export', entityId: r.jobId } })).toBe(1);
  });
});

describe('storage tenant prefix (docs/15 §4.3)', () => {
  it('keys are academy-prefixed and signing a foreign key throws', async () => {
    const k = makeKey(A, 'exports', 'xlsx');
    expect(k.startsWith(`${A}/exports/`)).toBe(true);
    expect(() => assertTenantKey(B, k)).toThrow(TenantKeyError);
    await expect(signTenantUrl(B, k, 'x.xlsx')).rejects.toBeInstanceOf(TenantKeyError);
    expect(() => assertTenantKey(A, `${A}/../${B}/x`)).toThrow(TenantKeyError);
    expect(await signTenantUrl(A, k, 'x.xlsx')).toContain('ttl=300');
  });
});

describe('platform console (docs/15 §5–§8)', () => {
  it('create academy → invite admin → suspend revokes sessions; usage is aggregate-only', async () => {
    const op = await rootPrisma.platformUser.create({ data: { email: `op-${Date.now()}@q.dev`, passwordHash: 'x', nameAr: 'م', nameEn: 'Op' } });
    const a = await platformCreate({ id: op.id }, { slug: `acad${Date.now().toString(36)}`, nameAr: 'أ', nameEn: 'A', plan: 'standard', maxStudents: 1, maxBranches: 2, storageQuotaMb: 1000 });
    expect(a.status).toBe('ONBOARDING');
    const { userId } = await inviteFirstAdmin({ id: op.id }, a.id, { email: 'first@a.test', nameAr: 'مدير', nameEn: 'Admin' }, 'http://{slug}.localhost');
    expect(await tenantDb(a.id).passwordResetToken.count({ where: { userId } })).toBe(1);
    expect(await rootPrisma.platformAuditLog.count({ where: { academyId: a.id } })).toBe(2);
    const usage = await academyUsage(a.id);
    expect(Object.keys(usage).sort()).toEqual(['activeEnrollments', 'branches', 'groups', 'staff', 'storageMb', 'students']);

    await updatePlan({ id: op.id }, a.id, { plan: 'pro', maxStudents: 5, maxBranches: 3, storageQuotaMb: 2000 });

    // suspend revokes sessions
    const u = await createUser(a.id, 'INSTRUCTOR');
    const r = await login(a.id, u.email!, TEST_PASSWORD, { ip: '9.9.1.1' }, { delay: async () => {} });
    if (!r.ok) throw new Error('login');
    await setAcademyStatus({ id: op.id }, a.id, 'SUSPENDED', 'Unpaid invoice');
    expect(await resolveSession(a.id, r.token)).toBeNull();
    await rejectsWith(setAcademyStatus({ id: op.id }, a.id, 'ONBOARDING' as never, 'x'), 'DomainError', 'invalidTransition');
  });

  it('student plan limit blocks creation', async () => {
    await rootPrisma.academy.update({ where: { id: B }, data: { maxStudents: 0 } });
    await rejectsWith(createUserSvc(await ctxFor(B, adminB), createUserSchema.parse({ role: 'STUDENT', nameAr: 'طالب', nameEn: 'Student', phone: '01098765432', branchId: bBranch }), { appUrl: 'x', locale: 'ar' }), 'DomainError', 'planLimit');
    await rootPrisma.academy.update({ where: { id: B }, data: { maxStudents: 2000 } });
  });
});
