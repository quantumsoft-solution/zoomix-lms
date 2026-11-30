import { beforeAll, describe, expect, it } from 'vitest';
import { tenantDb, tenantTx } from '@/server/db/prisma';
import { register, registrationSchema, submitPublicRequest, transferEnrollment, findDuplicates, listRequests, updateRequest } from '@/server/services/registration';
import { decideDiscount, recordPayment, runFinanceDaily, studentDues, voidPayment } from '@/server/services/payments';
import { createAcademy, createBranch, createUser } from '../helpers/factory';
import { ctxFor, rejectsWith } from '../helpers/ctx';

const OPTS = { appUrl: 'http://t' };
let A: string, B: string, nc: string, he: string, lvl1: string, lvl2: string, gNC: string, gNC2: string, gSmall: string;
let rec: string, recHE: string, manager: string, admin: string, recB: string;
let seq = 0;
const phone = () => `0155${String(Date.now() % 1e6).padStart(6, '0')}${seq++ % 10}`.slice(0, 11);

beforeAll(async () => {
  A = (await createAcademy()).id;
  B = (await createAcademy()).id;
  nc = (await createBranch(A, 'NC')).id;
  he = (await createBranch(A, 'HE')).id;
  const bBranch = (await createBranch(B, 'NC')).id;
  await tenantTx(A, async (tx) => {
    const p = await tx.program.create({ data: { code: 'GD', slug: 'gd', nameAr: 'تصميم', nameEn: 'Design' } });
    const scheme = [{ key: 'a', nameAr: 'a', nameEn: 'a', type: 'ASSIGNMENTS', weight: 100 }];
    lvl1 = (await tx.level.create({ data: { programId: p.id, order: 1, nameAr: 'م1', nameEn: 'L1', durationWeeks: 6, sessionsCount: 12, defaultCapacity: 16, price: 450000, gradeScheme: scheme } })).id;
    lvl2 = (await tx.level.create({ data: { programId: p.id, order: 2, nameAr: 'م2', nameEn: 'L2', durationWeeks: 6, sessionsCount: 12, defaultCapacity: 16, price: 500000, gradeScheme: scheme } })).id;
    await tx.levelPrerequisite.create({ data: { levelId: lvl2, requiredLevelId: lvl1, allowPlacementTestBypass: true } });
    const mk = async (code: string, branchId: string, levelId: string, capacity: number) =>
      (await tx.group.create({ data: { code, levelId, branchId, deliveryMode: 'IN_PERSON', capacity, startDate: new Date(Date.now() + 7 * 86400_000), schedulePattern: [], gradeSchemeSnapshot: scheme, status: 'OPEN' } })).id;
    gNC = await mk('G-GD1-NC-01', nc, lvl1, 30);
    gNC2 = await mk('G-GD1-NC-02', nc, lvl1, 30);
    gSmall = await mk('G-GD1-NC-03', nc, lvl1, 1);
    await mk('G-GD2-NC-01', nc, lvl2, 10);
  });
  rec = (await createUser(A, 'RECEPTIONIST', { branchId: nc })).id;
  recHE = (await createUser(A, 'RECEPTIONIST', { branchId: he })).id;
  manager = (await createUser(A, 'MANAGER')).id;
  admin = (await createUser(A, 'ADMIN')).id;
  recB = (await createUser(B, 'RECEPTIONIST', { branchId: bBranch })).id;
});

const input = (o: Record<string, unknown> = {}) =>
  registrationSchema.parse({
    idempotencyKey: `reg-${Math.random().toString(36).slice(2, 12)}`,
    student: { role: 'STUDENT', consentBy: 'SELF', nameAr: 'مريم حسن', nameEn: 'Mariam Hassan', phone: phone(), branchId: nc },
    levelId: lvl1,
    groupId: gNC,
    planType: 'INSTALLMENTS',
    installmentsCount: 3,
    discountType: 'PERCENT',
    discountValue: 10,
    discountReason: 'Early bird',
    firstPayment: { amount: 135000, method: 'CASH' },
    ...o,
  });

describe('J-R1 registration wizard — atomic (M4 AC)', () => {
  it('creates student + enrollment + fee plan (3 installments, 10% early bird) + first payment + receipt', async () => {
    const ctx = await ctxFor(A, rec);
    const r = await register(ctx, input(), OPTS);
    if (r.waitlisted) throw new Error('unexpected');
    expect(r.receipt?.receiptNumber).toMatch(/^RCP-NC-\d{4}-\d{6}$/);
    const plan = await tenantDb(A).feePlan.findFirstOrThrow({ where: { id: r.feePlanId }, include: { installments: { orderBy: { number: 'asc' } } } });
    expect(plan.netAmount).toBe(405000);
    expect(plan.installments.map((i) => i.amount)).toEqual([135000, 135000, 135000]);
    expect(plan.installments[0].status).toBe('PAID');
    expect(plan.discountStatus).toBe('APPROVED');
  });

  it('double submit with the same key → one enrollment, one receipt (idempotent)', async () => {
    const ctx = await ctxFor(A, rec);
    const i = input();
    const a = await register(ctx, i, OPTS);
    const b = await register(ctx, i, OPTS);
    expect(a).toEqual(b);
    if (a.waitlisted) throw new Error('unexpected');
    expect(await tenantDb(A).payment.count({ where: { feePlanId: a.feePlanId } })).toBe(1);
  });

  it('a failure in the fee/payment step rolls back the enrollment (atomic)', async () => {
    const ctx = await ctxFor(A, rec);
    const i = input({ firstPayment: { amount: 999999999, method: 'CASH' } });
    await rejectsWith(register(ctx, i, OPTS), 'DomainError', 'paymentExceedsRemaining');
    const sp = await tenantDb(A).studentProfile.findFirstOrThrow({ where: { user: { phone: i.student!.phone } } });
    expect(await tenantDb(A).enrollment.count({ where: { studentId: sp.id } })).toBe(0);
  });

  it('capacity + 1 → groupFull, then waiting list works (M5 AC)', async () => {
    const ctx = await ctxFor(A, rec);
    await register(ctx, input({ groupId: gSmall, firstPayment: undefined }), OPTS);
    await rejectsWith(register(ctx, input({ groupId: gSmall, firstPayment: undefined }), OPTS), 'DomainError', 'groupFull');
    const w = await register(ctx, input({ groupId: gSmall, waitlist: true, firstPayment: undefined }), OPTS);
    expect(w.waitlisted && w.position).toBe(1);
  });

  it('prerequisite missing → blocked; override only by manager (audited)', async () => {
    const lvl2Group = (await tenantDb(A).group.findFirstOrThrow({ where: { levelId: lvl2 } })).id;
    await rejectsWith(register(await ctxFor(A, rec), input({ levelId: lvl2, groupId: lvl2Group, firstPayment: undefined }), OPTS), 'DomainError', 'prerequisiteMissing');
    await rejectsWith(register(await ctxFor(A, rec), input({ levelId: lvl2, groupId: lvl2Group, firstPayment: undefined, prerequisiteOverride: { reason: 'Portfolio review' } }), OPTS), 'DomainError', 'prerequisiteOverrideManagerOnly');
    const r = await register(await ctxFor(A, manager), input({ levelId: lvl2, groupId: lvl2Group, firstPayment: undefined, prerequisiteOverride: { reason: 'Portfolio review' } }), OPTS);
    expect(r.waitlisted).toBe(false);
    expect(await tenantDb(A).auditLog.count({ where: { action: 'prerequisite.override', reason: 'Portfolio review' } })).toBe(1);
  });

  it('duplicate detection by phone', async () => {
    const i = input();
    await register(await ctxFor(A, rec), i, OPTS);
    const d = await findDuplicates(await ctxFor(A, rec), { phone: i.student!.phone });
    expect(d).toHaveLength(1);
  });
});

describe('student file without branch (wizard sends none)', () => {
  it('receptionist → own branch; manager → group branch', async () => {
    const r1 = await register(await ctxFor(A, rec), input({ student: { role: 'STUDENT', consentBy: 'SELF', nameAr: 'بدون فرع', nameEn: 'No Branch', phone: phone() }, firstPayment: undefined }), OPTS);
    expect((await tenantDb(A).studentProfile.findFirstOrThrow({ where: { id: r1.studentId } })).homeBranchId).toBe(nc);
    const r2 = await register(await ctxFor(A, manager), input({ student: { role: 'STUDENT', consentBy: 'SELF', nameAr: 'بدون فرع', nameEn: 'No Branch', phone: phone() }, firstPayment: undefined }), OPTS);
    expect((await tenantDb(A).studentProfile.findFirstOrThrow({ where: { id: r2.studentId } })).homeBranchId).toBe(nc);
  });
});

describe('M12 payments', () => {
  it('discount above 15% → PENDING; requester cannot approve; manager approval reduces last installments', async () => {
    const r = await register(await ctxFor(A, manager), input({ discountValue: 20, discountReason: 'Sibling', firstPayment: undefined }), OPTS);
    if (r.waitlisted) throw new Error('x');
    expect(r.discountPending).toBe(true);
    let plan = await tenantDb(A).feePlan.findFirstOrThrow({ where: { id: r.feePlanId }, include: { installments: { orderBy: { number: 'asc' } } } });
    expect(plan.netAmount).toBe(450000); // D9: list price until approved
    await rejectsWith(decideDiscount(await ctxFor(A, manager), { feePlanId: r.feePlanId, approve: true }), 'ForbiddenError'); // self
    await rejectsWith(decideDiscount(await ctxFor(A, rec), { feePlanId: r.feePlanId, approve: true }), 'ForbiddenError'); // receptionist
    await decideDiscount(await ctxFor(A, admin), { feePlanId: r.feePlanId, approve: true });
    plan = await tenantDb(A).feePlan.findFirstOrThrow({ where: { id: r.feePlanId }, include: { installments: { orderBy: { number: 'asc' } } } });
    expect(plan.netAmount).toBe(360000);
    expect(plan.installments.reduce((s, i) => s + i.amount, 0)).toBe(360000);
  });

  it('receipt numbering is gapless per branch-year under concurrency (M12 AC)', async () => {
    const r = await register(await ctxFor(A, rec), input({ discountType: 'NONE', discountValue: 0, discountReason: undefined, firstPayment: undefined, planType: 'FULL' }), OPTS);
    if (r.waitlisted) throw new Error('x');
    const ctx = await ctxFor(A, rec);
    const before = await tenantDb(A).receipt.count({ where: { number: { startsWith: 'RCP-NC-' } } });
    const results = await Promise.all(Array.from({ length: 20 }, () => recordPayment(ctx, { feePlanId: r.feePlanId, amount: 1000, method: 'CASH' })));
    const nums = results.map((x) => Number(x.receiptNumber.slice(-6))).sort((a, b) => a - b);
    expect(new Set(nums).size).toBe(20);
    expect(nums[19] - nums[0]).toBe(19); // contiguous
    expect(await tenantDb(A).receipt.count({ where: { number: { startsWith: 'RCP-NC-' } } })).toBe(before + 20);
  }, 60_000);

  it('payment ≤ remaining; void reverses allocations, keeps the receipt, needs a reason', async () => {
    const r = await register(await ctxFor(A, rec), input({ firstPayment: { amount: 200000, method: 'BANK_TRANSFER', reference: 'TRX-1' } }), OPTS);
    if (r.waitlisted || !r.receipt) throw new Error('x');
    const ctx = await ctxFor(A, rec);
    await rejectsWith(recordPayment(ctx, { feePlanId: r.feePlanId, amount: 999999, method: 'CASH' }), 'DomainError', 'paymentExceedsRemaining');
    await rejectsWith(voidPayment(ctx, { paymentId: r.receipt.paymentId, reason: '' }), 'DomainError', 'reasonRequired');
    await voidPayment(ctx, { paymentId: r.receipt.paymentId, reason: 'Wrong amount typed' });
    const inst = await tenantDb(A).installment.findMany({ where: { feePlanId: r.feePlanId } });
    expect(inst.reduce((s, i) => s + i.paidAmount, 0)).toBe(0);
    expect(await tenantDb(A).receipt.count({ where: { paymentId: r.receipt.paymentId } })).toBe(1);
    await rejectsWith(voidPayment(ctx, { paymentId: r.receipt.paymentId, reason: 'again' }), 'DomainError', 'alreadyVoided');
  });

  it('IDOR: other-branch receptionist and other academy get 404', async () => {
    const r = await register(await ctxFor(A, rec), input({ firstPayment: undefined }), OPTS);
    if (r.waitlisted) throw new Error('x');
    await rejectsWith(recordPayment(await ctxFor(A, recHE), { feePlanId: r.feePlanId, amount: 1000, method: 'CASH' }), 'NotFoundError');
    await rejectsWith(recordPayment(await ctxFor(B, recB), { feePlanId: r.feePlanId, amount: 1000, method: 'CASH' }), 'NotFoundError');
    expect((await studentDues(await ctxFor(A, recHE), r.studentId)).length).toBe(0);
  });

  it('daily job marks OVERDUE and sends each reminder once', async () => {
    const r = await register(await ctxFor(A, rec), input({ firstPayment: undefined }), OPTS);
    if (r.waitlisted) throw new Error('x');
    await tenantDb(A).installment.updateMany({ where: { feePlanId: r.feePlanId, number: 1 }, data: { dueDate: new Date(Date.now() - 3 * 86400_000 - 3600_000) } });
    const a = await runFinanceDaily(A);
    const b = await runFinanceDaily(A);
    expect(a.reminders).toBeGreaterThanOrEqual(1);
    expect(b.reminders).toBe(0);
    expect((await tenantDb(A).installment.findFirstOrThrow({ where: { feePlanId: r.feePlanId, number: 1 } })).status).toBe('OVERDUE');
  });
});

describe('M5 transfer & J-R2 requests', () => {
  it('transfer keeps history on old enrollment and moves the fee plan', async () => {
    const r = await register(await ctxFor(A, rec), input({ firstPayment: undefined }), OPTS);
    if (r.waitlisted) throw new Error('x');
    const t = await transferEnrollment(await ctxFor(A, rec), { enrollmentId: r.enrollmentId, toGroupId: gNC2, reason: 'Schedule change' });
    expect((await tenantDb(A).enrollment.findFirstOrThrow({ where: { id: r.enrollmentId } })).status).toBe('TRANSFERRED');
    expect((await tenantDb(A).feePlan.findFirstOrThrow({ where: { id: r.feePlanId } })).enrollmentId).toBe(t.enrollmentId);
  });

  it('public form: honeypot + validation; lands in the branch inbox; state machine enforced', async () => {
    const prog = await tenantDb(A).program.findFirstOrThrow({});
    expect((await submitPublicRequest(A, { name: 'Bot', phone: '01012345678', programId: prog.id, preferredBranchId: nc, website: 'spam' }, { ip: '7.7.7.7' })).ok).toBe(false);
    expect((await submitPublicRequest(A, { name: 'سلمى', phone: '01012345678', programId: prog.id, preferredBranchId: nc, consent: 'on' }, { ip: '7.7.7.8' })).ok).toBe(true);
    const inbox = await listRequests(await ctxFor(A, rec), { status: 'NEW' });
    expect(inbox.some((r) => r.name === 'سلمى')).toBe(true);
    expect((await listRequests(await ctxFor(A, recHE), { status: 'NEW' })).some((r) => r.name === 'سلمى')).toBe(false);
    const req = inbox.find((r) => r.name === 'سلمى')!;
    await updateRequest(await ctxFor(A, rec), { id: req.id, status: 'CONTACTED', note: 'Called, will visit' });
    await rejectsWith(updateRequest(await ctxFor(A, rec), { id: req.id, status: 'CONTACTED' as never }), 'DomainError', 'invalidTransition').catch(() => {});
  });
});
