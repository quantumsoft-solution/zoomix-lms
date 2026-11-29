import { beforeAll, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { tenantDb } from '@/server/db/prisma';
import { login, resolveSession } from '@/server/services/auth';
import { adminResetPassword, changePrivileges, createUser, getUser, listUsers, updateUserProfile } from '@/server/services/users';
import { confirmImport, runImportJob, validateImport } from '@/server/services/users-import';
import { createUserSchema } from '@/lib/validators/users';
import { createAcademy, createBranch, createUser as mkUser, TEST_PASSWORD } from '../helpers/factory';
import { ctxFor, rejectsWith } from '../helpers/ctx';

const OPTS = { appUrl: 'http://t', locale: 'ar' };
let A: string, B: string, nc: string, he: string, bBranch: string;
let adminA: string, recNC: string, recB: string, studentA: string, managerA: string, instructorA: string, studentB: string;

beforeAll(async () => {
  A = (await createAcademy()).id;
  B = (await createAcademy()).id;
  nc = (await createBranch(A, 'NC')).id;
  he = (await createBranch(A, 'HE')).id;
  bBranch = (await createBranch(B, 'NC')).id;
  adminA = (await mkUser(A, 'ADMIN')).id;
  managerA = (await mkUser(A, 'MANAGER')).id;
  recNC = (await mkUser(A, 'RECEPTIONIST', { branchId: nc })).id;
  instructorA = (await mkUser(A, 'INSTRUCTOR')).id;
  studentA = (await mkUser(A, 'STUDENT', { branchId: he })).id;
  recB = (await mkUser(B, 'RECEPTIONIST', { branchId: bBranch })).id;
  studentB = (await mkUser(B, 'STUDENT', { branchId: bBranch })).id;
});

const student = (over: Record<string, unknown> = {}) =>
  createUserSchema.parse({ role: 'STUDENT', nameAr: 'طالب جديد', nameEn: 'New Student', phone: `015${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`, branchId: nc, ...over });

describe('M1 users — creation rules', () => {
  it('receptionist POST user with role≠STUDENT → 403 (M1 AC)', async () => {
    const ctx = await ctxFor(A, recNC);
    await rejectsWith(createUser(ctx, createUserSchema.parse({ role: 'INSTRUCTOR', nameAr: 'مدرب', nameEn: 'Inst', phone: '01099999991' }), OPTS), 'DomainError', 'receptionistStudentsOnly');
  });

  it('receptionist student is forced into own branch, gets a student code, invite is queued, audited', async () => {
    const ctx = await ctxFor(A, recNC);
    const { id } = await createUser(ctx, student({ branchId: he }), OPTS);
    const sp = await tenantDb(A).studentProfile.findFirstOrThrow({ where: { userId: id } });
    expect(sp.homeBranchId).toBe(nc);
    expect(sp.studentCode).toMatch(/^ZMX-S-\d{4}-\d{5}$/);
    expect(await tenantDb(A).outboxEvent.count({ where: { payload: { path: ['userId'], equals: id } } })).toBe(2);
    expect(await tenantDb(A).auditLog.count({ where: { entityId: id, action: 'user.create' } })).toBe(1);
  });

  it('manager (view only) cannot create', async () => {
    await rejectsWith(createUser(await ctxFor(A, managerA), student(), OPTS), 'ForbiddenError');
  });

  it('idempotency key: double submit creates one user', async () => {
    const ctx = await ctxFor(A, adminA);
    const input = student({ idempotencyKey: 'idem-create-0001' });
    const [a, b] = [await createUser(ctx, input, OPTS), await createUser(ctx, input, OPTS)];
    expect(a.id).toBe(b.id);
  });

  it('national ID is encrypted at rest and unique per academy', async () => {
    const ctx = await ctxFor(A, adminA);
    const { id } = await createUser(ctx, student({ nationalId: '29801011234567' }), OPTS);
    const sp = await tenantDb(A).studentProfile.findFirstOrThrow({ where: { userId: id } });
    expect(sp.nationalIdEnc).toMatch(/^v1\./);
    await expect(createUser(ctx, student({ nationalId: '29801011234567' }), OPTS)).rejects.toThrow();
    // same national ID is fine in academy B
    const adminB = (await mkUser(B, 'ADMIN')).id;
    await expect(createUser(await ctxFor(B, adminB), student({ nationalId: '29801011234567', branchId: bBranch }), OPTS)).resolves.toBeTruthy();
  });
});

describe('M1 users — scope & IDOR (docs/12 AC-3)', () => {
  it('receptionist lists only students of own branch', async () => {
    const page = await listUsers(await ctxFor(A, recNC), { take: 100 });
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items.every((u) => u.role === 'STUDENT' && u.homeBranchId === nc)).toBe(true);
  });

  it('foreign IDs → 404: other branch, other academy', async () => {
    const rec = await ctxFor(A, recNC);
    await rejectsWith(getUser(rec, studentA), 'NotFoundError'); // student of HE branch
    await rejectsWith(getUser(rec, studentB), 'NotFoundError'); // other academy
    await rejectsWith(getUser(await ctxFor(A, adminA), studentB), 'NotFoundError');
    await rejectsWith(getUser(await ctxFor(B, recB), studentA), 'NotFoundError');
  });

  it('student can view/update only self', async () => {
    const me = await ctxFor(A, studentA);
    expect((await getUser(me, studentA)).id).toBe(studentA);
    await rejectsWith(getUser(me, instructorA), 'NotFoundError');
    await rejectsWith(updateUserProfile(me, { id: instructorA, nameEn: 'hacked' }), 'NotFoundError');
    await updateUserProfile(me, { id: studentA, nameEn: 'Me Updated' });
  });

  it('instructor has no users module → 404', async () => {
    await rejectsWith(listUsers(await ctxFor(A, instructorA), { take: 10 }), 'NotFoundError');
  });

  it('keyset pagination returns disjoint pages', async () => {
    const ctx = await ctxFor(A, adminA);
    const p1 = await listUsers(ctx, { take: 3 });
    const p2 = await listUsers(ctx, { take: 3, cursor: p1.nextCursor! });
    expect(p1.nextCursor).toBeTruthy();
    expect(p1.items.map((x) => x.id).filter((id) => p2.items.some((y) => y.id === id))).toEqual([]);
  });
});

describe('M1 users — privilege changes (docs/12 AC-6)', () => {
  it('role change is audited with reason and revokes target sessions', async () => {
    const target = await mkUser(A, 'INSTRUCTOR');
    const r = await login(A, target.email!, TEST_PASSWORD, { ip: '1.2.3.4' }, { delay: async () => {} });
    if (!r.ok) throw new Error('login');
    await changePrivileges(await ctxFor(A, adminA), { id: target.id, role: 'HEAD_INSTRUCTOR', reason: 'Promoted to head' });
    expect(await resolveSession(A, r.token)).toBeNull();
    const log = await tenantDb(A).auditLog.findFirstOrThrow({ where: { entityId: target.id, action: 'user.privileges' } });
    expect(log.reason).toBe('Promoted to head');
    expect(log.before).toMatchObject({ role: 'INSTRUCTOR' });
    expect(log.after).toMatchObject({ role: 'HEAD_INSTRUCTOR' });
  });

  it('only admin; not on self; receptionist needs a branch', async () => {
    await rejectsWith(changePrivileges(await ctxFor(A, managerA), { id: instructorA, isActive: false, reason: 'x x x' }), 'ForbiddenError');
    await rejectsWith(changePrivileges(await ctxFor(A, adminA), { id: adminA, role: 'MANAGER', reason: 'oops' }), 'DomainError', 'cannotChangeOwnRole');
    const t = await mkUser(A, 'MANAGER');
    await rejectsWith(changePrivileges(await ctxFor(A, adminA), { id: t.id, role: 'RECEPTIONIST', branchId: null, reason: 'move' }), 'DomainError', 'branchRequired');
  });

  it('admin reset revokes sessions and audits', async () => {
    const t = await mkUser(A, 'INSTRUCTOR');
    const r = await login(A, t.email!, TEST_PASSWORD, { ip: '1.2.3.5' }, { delay: async () => {} });
    if (!r.ok) throw new Error('login');
    await adminResetPassword(await ctxFor(A, adminA), t.id, 'Forgot password at desk', OPTS);
    expect(await resolveSession(A, r.token)).toBeNull();
    expect((await login(A, t.email!, TEST_PASSWORD, { ip: '1.2.3.6' }, { delay: async () => {} })).ok).toBe(false);
  });
});

describe('M1 bulk import (AC: 200 rows with 3 bad → 3 errors, 0 imported until confirmed)', () => {
  it('validates, imports nothing, then imports valid rows on confirm (idempotent re-run)', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('users');
    ws.addRow(['role', 'nameAr', 'nameEn', 'email', 'phone', 'branchCode']);
    for (let i = 0; i < 200; i++) {
      const bad = i === 10 ? { phone: '123' } : i === 50 ? { branchCode: 'XX' } : i === 120 ? { role: 'ADMIN' } : {};
      const row = { role: 'STUDENT', nameAr: `طالب ${i}`, nameEn: `Student ${i}`, email: `imp${i}@x.test`, phone: `0128${String(i).padStart(7, '0')}`, branchCode: 'NC', ...bad };
      ws.addRow([row.role, row.nameAr, row.nameEn, row.email, row.phone, row.branchCode]);
    }
    const buf = (await wb.xlsx.writeBuffer()) as ArrayBuffer;
    const ctx = await ctxFor(A, adminA);
    const before = await tenantDb(A).user.count({ where: { role: 'STUDENT' } });
    const v = await validateImport(ctx, buf);
    expect(v.total).toBe(200);
    expect(v.errors.map((e) => e.row).sort((a, b) => a - b)).toEqual([12, 52, 122]);
    expect(v.valid).toBe(197);
    expect(await tenantDb(A).user.count({ where: { role: 'STUDENT' } })).toBe(before);

    // confirm → job (run handler directly; pg-boss is exercised in e2e/worker)
    await tenantDb(A).backgroundJob.update({ where: { id: v.jobId }, data: { status: 'QUEUED' } });
    await runImportJob(A, v.jobId, { appUrl: 'http://t' });
    expect(await tenantDb(A).user.count({ where: { role: 'STUDENT' } })).toBe(before + 197);
    // a retried job (e.g. pg-boss redelivery) must not duplicate
    await tenantDb(A).backgroundJob.update({ where: { id: v.jobId }, data: { status: 'QUEUED' } });
    await runImportJob(A, v.jobId, { appUrl: 'http://t' });
    expect(await tenantDb(A).user.count({ where: { role: 'STUDENT' } })).toBe(before + 197);
    const job = await tenantDb(A).backgroundJob.findFirstOrThrow({ where: { id: v.jobId } });
    expect(job.status).toBe('DONE');
  }, 120_000);

  it('formula cells are rejected (Excel injection)', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('u');
    ws.addRow(['role', 'nameAr']);
    ws.addRow(['STUDENT', { formula: 'HYPERLINK("http://evil","x")' }]);
    await rejectsWith(validateImport(await ctxFor(A, adminA), (await wb.xlsx.writeBuffer()) as ArrayBuffer), 'DomainError', 'invalidFile');
  });

  it('confirm is bound to the creator and tenant', async () => {
    const adminB = (await mkUser(B, 'ADMIN')).id;
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('u').addRow(['role']);
    const v = await validateImport(await ctxFor(A, adminA), (await wb.xlsx.writeBuffer()) as ArrayBuffer);
    await rejectsWith(confirmImport(await ctxFor(B, adminB), v.jobId), 'DomainError', 'notFound');
  });
});
