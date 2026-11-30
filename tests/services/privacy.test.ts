import { beforeAll, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { tenantDb, tenantTx } from '@/server/db/prisma';
import { collectStudentData, eraseStudent, requestStudentExport, retentionSweepTx, runStudentExport } from '@/server/services/privacy';
import { registrationSchema, submitPublicRequest } from '@/server/services/registration';
import { sweepPlatformRetention } from '@/server/platform/retention';
import { rootPrisma } from '@/server/db/prisma';
import { storage } from '@/server/storage/storage';
import { encryptField, hmac } from '@/server/security/crypto';
import { ageAt, isMinor } from '@/lib/privacy';
import { createAcademy, createBranch, createUser } from '../helpers/factory';
import { ctxFor, rejectsWith } from '../helpers/ctx';

let A: string, nc: string, admin: string, manager: string, studentUser: string, sp: string, code: string, fileKey: string;
void ExcelJS;

beforeAll(async () => {
  A = (await createAcademy()).id;
  nc = (await createBranch(A, 'NC')).id;
  admin = (await createUser(A, 'ADMIN')).id;
  manager = (await createUser(A, 'MANAGER')).id;
  studentUser = (await createUser(A, 'STUDENT', { branchId: nc, email: 'dsr@test.local' })).id;
  fileKey = `${A}/submissions/dsr-file.pdf`;
  await storage().put(fileKey, Buffer.from('%PDF-1.4 secret'), 'application/pdf');
  await tenantTx(A, async (tx) => {
    const p = await tx.studentProfile.update({ where: { userId: studentUser }, data: { nationalIdEnc: encryptField('29001011234567'), nationalIdHash: hmac('29001011234567', A), guardianName: 'ولي', birthDate: new Date('2001-01-01T00:00:00Z') } });
    sp = p.id;
    code = p.studentCode;
    const prog = await tx.program.create({ data: { code: 'GD', slug: 'gd', nameAr: 'ت', nameEn: 'D' } });
    const l = await tx.level.create({ data: { programId: prog.id, order: 1, nameAr: 'م', nameEn: 'L', durationWeeks: 1, sessionsCount: 1, defaultCapacity: 5, price: 1000, gradeScheme: [] } });
    const g = await tx.group.create({ data: { code: 'G-DSR', levelId: l.id, branchId: nc, deliveryMode: 'IN_PERSON', capacity: 5, startDate: new Date(), schedulePattern: [], gradeSchemeSnapshot: [], status: 'COMPLETED' } });
    await tx.enrollment.create({ data: { studentId: sp, groupId: g.id, status: 'COMPLETED' } });
    const a = await tx.assignment.create({ data: { groupId: g.id, title: 'A', instructions: 'i', dueAt: new Date(), maxScore: 10, createdById: admin } });
    await tx.submission.create({ data: { assignmentId: a.id, studentId: sp, text: 'my phone is 010…', files: [{ key: fileKey, name: 'cv.pdf', size: 10, mime: 'application/pdf' }] } });
  });
});

describe('PDPL data-subject procedure (Phase 6)', () => {
  it('age / minor helpers', () => {
    expect(ageAt(new Date('2008-12-01T00:00:00Z'), new Date('2026-11-29T00:00:00Z'))).toBe(17);
    expect(isMinor(new Date('2008-11-29T00:00:00Z'), new Date('2026-11-29T00:00:00Z'))).toBe(false);
    expect(isMinor(null)).toBe(false);
  });

  it('registration wizard requires consent; under-18 needs guardian consent + name', () => {
    const base = { idempotencyKey: 'k-12345678', levelId: 'l', groupId: 'g', student: { role: 'STUDENT', nameAr: 'طالب', nameEn: 'Student', phone: '01012345678' } };
    expect(registrationSchema.safeParse(base).success).toBe(false);
    expect(registrationSchema.safeParse({ ...base, student: { ...base.student, consentBy: 'SELF' } }).success).toBe(true);
    const minor = { ...base.student, birthDate: '2015-01-01', consentBy: 'SELF' };
    expect(registrationSchema.safeParse({ ...base, student: minor }).success).toBe(false);
    expect(registrationSchema.safeParse({ ...base, student: { ...minor, consentBy: 'GUARDIAN', guardianName: 'ولي الأمر' } }).success).toBe(true);
  });

  it('public form rejects a request without consent and stores the consent time + version', async () => {
    const B = (await createAcademy()).id;
    const b = await createBranch(B, 'NC');
    const prog = await tenantDb(B).program.create({ data: { code: 'GD', slug: 'gd', nameAr: 'ت', nameEn: 'D' } });
    const req = { name: 'طالب جديد', phone: '01012345678', programId: prog.id, preferredBranchId: b.id };
    expect(await submitPublicRequest(B, req, { ip: '7.7.7.1' })).toEqual({ ok: false, error: 'consentRequired' });
    expect(await submitPublicRequest(B, { ...req, consent: 'on' }, { ip: '7.7.7.1' })).toEqual({ ok: true });
    const r = await tenantDb(B).registrationRequest.findFirstOrThrow({});
    expect(r.consentAt).toBeInstanceOf(Date);
    expect(r.consentVersion).toBe('2026-11');
  });

  it('only the Admin may export or erase; manager → forbidden', async () => {
    await rejectsWith(requestStudentExport(await ctxFor(A, manager), sp), 'ForbiddenError');
    await rejectsWith(eraseStudent(await ctxFor(A, manager), { studentProfileId: sp, reason: 'student asked to be erased', confirmCode: code }), 'ForbiddenError');
  });

  it('export collects the student data (decrypted national ID, files) as an audited job', async () => {
    const data = await tenantTx(A, (tx) => collectStudentData(tx, sp));
    expect(data.data.profile.nationalId).toBe('29001011234567');
    expect(data.data.enrollments).toHaveLength(1);
    expect(data.keys).toEqual([fileKey]);
    const ctx = await ctxFor(A, admin);
    const { jobId } = await requestStudentExport(ctx, sp);
    await runStudentExport(A, jobId);
    const job = await tenantDb(A).backgroundJob.findFirstOrThrow({ where: { id: jobId } });
    expect(job.status).toBe('DONE');
    const zip = await storage().get((job.result as { key: string }).key);
    expect(zip?.subarray(0, 2).toString()).toBe('PK');
    expect((job.result as { files: number }).files).toBe(1);
    expect(await tenantDb(A).auditLog.count({ where: { action: 'privacy.export', entityId: sp } })).toBe(1);
  });

  it('erasure needs the typed student code + reason, then strips identifiers, files and sessions', async () => {
    const ctx = await ctxFor(A, admin);
    await rejectsWith(eraseStudent(ctx, { studentProfileId: sp, reason: 'student asked to be erased', confirmCode: 'WRONG' }), 'DomainError', 'confirmMismatch');
    await rejectsWith(eraseStudent(ctx, { studentProfileId: sp, reason: 'short', confirmCode: code }), 'DomainError', 'reasonRequired');
    await tenantDb(A).authSession.create({ data: { id: `dsr-${Date.now()}`, userId: studentUser, expiresAt: new Date(Date.now() + 3600_000) } });
    expect(await eraseStudent(ctx, { studentProfileId: sp, reason: 'student asked to be erased (PDPL)', confirmCode: code })).toEqual({ erased: true, files: 1 });
    const db = tenantDb(A);
    const p = await db.studentProfile.findFirstOrThrow({ where: { id: sp }, include: { user: true } });
    expect(p).toMatchObject({ nationalIdEnc: null, nationalIdHash: null, guardianName: null, birthDate: null, nameEn: 'Erased student' });
    expect(p.anonymizedAt).toBeInstanceOf(Date);
    expect(p.user).toMatchObject({ email: null, phone: null, isActive: false });
    expect(await db.authSession.count({ where: { userId: studentUser } })).toBe(0);
    expect((await db.submission.findFirstOrThrow({ where: { studentId: sp } })).text).toBeNull();
    expect(await storage().get(fileKey)).toBeNull();
    expect(await db.enrollment.count({ where: { studentId: sp } })).toBe(1); // records kept, anonymized
    expect(await db.auditLog.count({ where: { action: 'privacy.erase', entityId: sp } })).toBe(1);
    await rejectsWith(eraseStudent(ctx, { studentProfileId: sp, reason: 'student asked to be erased again', confirmCode: code }), 'DomainError', 'invalidTransition');
  });

  it('cannot erase a student with an active enrollment', async () => {
    const u = await createUser(A, 'STUDENT', { branchId: nc });
    const s2 = await tenantTx(A, async (tx) => {
      const p = await tx.studentProfile.findFirstOrThrow({ where: { userId: u.id } });
      const g = await tx.group.findFirstOrThrow({ where: { code: 'G-DSR' } });
      await tx.enrollment.create({ data: { studentId: p.id, groupId: g.id, status: 'ACTIVE' } });
      return p;
    });
    await rejectsWith(eraseStudent(await ctxFor(A, admin), { studentProfileId: s2.id, reason: 'student asked to be erased', confirmCode: s2.studentCode }), 'DomainError', 'activeEnrollment');
  });

  it('retention: students inactive ≥ 5 years are anonymized; recent ones are kept', async () => {
    const old = await createUser(A, 'STUDENT', { branchId: nc });
    const recent = await createUser(A, 'STUDENT', { branchId: nc });
    const longAgo = new Date(Date.now() - 6 * 365 * 86400_000);
    await tenantTx(A, async (tx) => {
      await tx.studentProfile.update({ where: { userId: old.id }, data: { createdAt: longAgo } });
      await tx.user.update({ where: { id: old.id }, data: { lastLoginAt: longAgo } });
    });
    const r = await tenantTx(A, (tx) => retentionSweepTx(tx));
    expect(r.anonymized).toBeGreaterThanOrEqual(1);
    const [o, n] = await Promise.all([tenantDb(A).studentProfile.findFirstOrThrow({ where: { userId: old.id } }), tenantDb(A).studentProfile.findFirstOrThrow({ where: { userId: recent.id } })]);
    expect(o.anonymizedAt).toBeInstanceOf(Date);
    expect(n.anonymizedAt).toBeNull();
    expect(await tenantDb(A).auditLog.count({ where: { action: 'privacy.retention', entityId: o.id } })).toBe(1);
  });

  it('platform retention deletes sign-in attempt rows older than 90 days only', async () => {
    const key = `test-ret:${Date.now()}`;
    await rootPrisma.rateLimitHit.createMany({ data: [{ key, createdAt: new Date(Date.now() - 91 * 86400_000) }, { key }] });
    await sweepPlatformRetention();
    expect(await rootPrisma.rateLimitHit.count({ where: { key } })).toBe(1);
  });
});
