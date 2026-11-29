import { beforeAll, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { tenantDb, tenantTx } from '@/server/db/prisma';
import { confirmMigration, runMigrationJob, toMinor, validateMigration, COLUMNS, type MigrationKind } from '@/server/services/data-migration';
import { createAcademy, createBranch, createUser } from '../helpers/factory';
import { ctxFor, rejectsWith } from '../helpers/ctx';

const SCHEME = [{ key: 'attendance', nameAr: 'ح', nameEn: 'T', type: 'ATTENDANCE', weight: 100 }];
let A: string, admin: string, manager: string, rec: string, studentCode: string, student2Code: string;

async function sheet(kind: MigrationKind, rows: Record<string, string | number>[]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(kind);
  ws.addRow([...COLUMNS[kind]]);
  for (const r of rows) ws.addRow(COLUMNS[kind].map((c) => r[c] ?? null));
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

beforeAll(async () => {
  A = (await createAcademy()).id;
  const nc = (await createBranch(A, 'NC')).id;
  admin = (await createUser(A, 'ADMIN')).id;
  manager = (await createUser(A, 'MANAGER')).id;
  rec = (await createUser(A, 'RECEPTIONIST', { branchId: nc })).id;
  await createUser(A, 'INSTRUCTOR', { email: 'mig.instructor@test.local' });
  const s1 = await createUser(A, 'STUDENT', { branchId: nc });
  const s2 = await createUser(A, 'STUDENT', { branchId: nc });
  await tenantTx(A, async (tx) => {
    await tx.room.create({ data: { branchId: nc, name: 'Lab 1', capacity: 20 } });
    const p = await tx.program.create({ data: { code: 'GD', slug: 'gd', nameAr: 'تصميم', nameEn: 'Design' } });
    const l = await tx.level.create({ data: { programId: p.id, order: 1, nameAr: 'م1', nameEn: 'L1', durationWeeks: 2, sessionsCount: 4, defaultCapacity: 10, price: 100000, gradeScheme: SCHEME as never } });
    const l2 = await tx.level.create({ data: { programId: p.id, order: 2, nameAr: 'م2', nameEn: 'L2', durationWeeks: 2, sessionsCount: 4, defaultCapacity: 10, price: 100000, gradeScheme: SCHEME as never } });
    await tx.levelPrerequisite.create({ data: { levelId: l2.id, requiredLevelId: l.id } });
    studentCode = (await tx.studentProfile.findFirstOrThrow({ where: { userId: s1.id } })).studentCode;
    student2Code = (await tx.studentProfile.findFirstOrThrow({ where: { userId: s2.id } })).studentCode;
  });
});

describe('data migration (Phase 5)', () => {
  it('toMinor converts EGP text to piasters and rejects garbage', () => {
    expect(toMinor('1,500.50')).toBe(150050);
    expect(toMinor('')).toBe(0);
    expect(toMinor('-5')).toBeNull();
    expect(toMinor('abc')).toBeNull();
  });

  it('only the Admin may migrate (manager 403, receptionist has no groups.create)', async () => {
    const buf = await sheet('groups', []);
    await rejectsWith(validateMigration(await ctxFor(A, manager), 'groups', buf), 'DomainError', 'forbidden');
    await expect(validateMigration(await ctxFor(A, rec), 'groups', buf)).rejects.toThrow();
  });

  let groupCode = '';
  it('groups: validates every row, writes nothing until confirmed, then imports idempotently', async () => {
    const ctx = await ctxFor(A, admin);
    const base = { programCode: 'GD', levelOrder: 1, branchCode: 'NC', deliveryMode: 'IN_PERSON', capacity: 2, instructorEmail: 'mig.instructor@test.local', roomName: 'lab 1', startDate: '2026-12-05', days: '6,1', startTime: '18:00', endTime: '20:00' };
    const buf = await sheet('groups', [
      base,
      { ...base, branchCode: 'XX' },
      { ...base, instructorEmail: 'nobody@test.local' },
      { ...base, programCode: 'ZZ' },
      { ...base, roomName: '', deliveryMode: 'HYBRID' },
      { ...base, days: '9' },
    ]);
    const v = await validateMigration(ctx, 'groups', buf);
    expect(v.total).toBe(6);
    expect(v.valid).toBe(1);
    expect(v.errors.map((e) => e.code)).toEqual(['unknownBranch', 'unknownInstructor', 'unknownLevel', 'roomRequired', 'invalid']);
    expect(await tenantDb(A).group.count()).toBe(0); // nothing imported before confirmation (M1 AC)
    // another academy's admin can't confirm this batch
    const B = (await createAcademy()).id;
    await createBranch(B, 'NC');
    await rejectsWith(confirmMigration(await ctxFor(B, (await createUser(B, 'ADMIN')).id), 'groups', v.jobId), 'DomainError', 'notFound');
    await rejectsWith(confirmMigration(ctx, 'balances', v.jobId), 'DomainError', 'notFound'); // wrong kind
    await runMigrationJob(A, v.jobId);
    await runMigrationJob(A, v.jobId); // retry → same idempotency keys → no duplicates
    const groups = await tenantDb(A).group.findMany({ include: { _count: { select: { sessions: true } } } });
    expect(groups).toHaveLength(1);
    expect(groups[0]._count.sessions).toBe(4);
    groupCode = groups[0].code;
    const job = await tenantDb(A).backgroundJob.findFirstOrThrow({ where: { id: v.jobId } });
    expect((job.result as { created: number }).created).toBe(1);
    // the same row again now conflicts with the group just created (same instructor + room + times)
    const again = await validateMigration(ctx, 'groups', await sheet('groups', [base]));
    expect(again.errors.map((e) => e.code)).toEqual(['scheduleConflict']);
  });

  it('balances: enrollment + fee plan + opening payment (reference MIGRATION) through the registration service', async () => {
    const ctx = await ctxFor(A, admin);
    const buf = await sheet('balances', [
      { studentCode, groupCode, planType: 'INSTALLMENTS', installmentsCount: 2, firstDueDate: '2026-12-01', paidAmount: '400', method: 'cash' },
      { studentCode: 'NOPE', groupCode },
      { studentCode: student2Code, groupCode: 'G-NOPE' },
      { studentCode: student2Code, groupCode, paidAmount: '5000' },
      { studentCode, groupCode }, // duplicate of row 2 in the same file
    ]);
    const v = await validateMigration(ctx, 'balances', buf);
    expect(v.valid).toBe(1);
    expect(v.errors.map((e) => e.code)).toEqual(['unknownStudent', 'unknownGroup', 'paidExceedsPrice', 'alreadyEnrolled']);
    await runMigrationJob(A, v.jobId);
    await runMigrationJob(A, v.jobId);
    const db = tenantDb(A);
    const sp = await db.studentProfile.findFirstOrThrow({ where: { studentCode } });
    const enr = await db.enrollment.findMany({ where: { studentId: sp.id }, include: { feePlan: { include: { installments: { orderBy: { number: 'asc' } }, payments: true } } } });
    expect(enr).toHaveLength(1);
    const plan = enr[0].feePlan!;
    expect(plan.netAmount).toBe(100000);
    expect(plan.installments.map((i) => i.amount)).toEqual([50000, 50000]);
    expect(plan.installments[0].dueDate.toISOString().slice(0, 10)).toBe('2026-12-01');
    expect(plan.payments).toHaveLength(1);
    expect(plan.payments[0]).toMatchObject({ amount: 40000, method: 'CASH', reference: 'MIGRATION' });
    expect(plan.installments[0]).toMatchObject({ paidAmount: 40000, status: expect.stringMatching(/PARTIAL|PENDING/) });
    expect(await db.auditLog.count({ where: { action: 'enrollment.create', entityId: enr[0].id } })).toBe(1);
  });

  it('rejects non-xlsx content and formula cells', async () => {
    const ctx = await ctxFor(A, admin);
    await rejectsWith(validateMigration(ctx, 'groups', new TextEncoder().encode('not a workbook').buffer as ArrayBuffer), 'DomainError', 'invalidFile');
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('g');
    ws.addRow(['studentCode', 'groupCode']);
    ws.addRow([{ formula: '1+1' }, 'x']);
    await rejectsWith(validateMigration(ctx, 'balances', (await wb.xlsx.writeBuffer()) as ArrayBuffer), 'DomainError', 'invalidFile');
  });
});
