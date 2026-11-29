/**
 * M12 Payments & installments. OWNS: FeePlan, Installment, Payment, PaymentAllocation, Receipt,
 * ReceiptSequence, FollowUpNote.
 * Receptionist records payments & receipts (own branch) and has no academic access (docs/02 §5).
 */
import type { PaymentMethod, Prisma } from '@prisma/client';
import type { UserCtx } from '../ctx';
import type { Tx } from '../db/prisma';
import { tenantDb, tenantTx } from '../db/prisma';
import { assertCan, assertNotSelfApproval, ForbiddenError, NotFoundError } from '../auth/permissions';
import { scopeWhere } from '../auth/scope';
import { audit } from '../audit/audit';
import { DomainError } from '../core/errors';
import { withIdempotency } from '../core/idempotency';
import { afterCursor, decodeCursor, toPage } from '../core/pagination';
import { getSettings } from '../settings';
import { installmentStatus } from '../state/machines';
import { allocatePayment, discountAmount, discountPercent, receiptNumber, reduceFromEnd, splitInstallments, type DiscountType } from '../finance/money';
import { notify } from './notifications';
import { handlers } from '../jobs/handlers';

export const OWNS = ['feePlan', 'installment', 'payment', 'paymentAllocation', 'receipt', 'receiptSequence', 'followUpNote'] as const;

export interface FeePlanInput {
  enrollmentId: string;
  listPrice: number;
  discountType: DiscountType;
  discountValue: number;
  discountReason?: string;
  planType: 'FULL' | 'INSTALLMENTS';
  installmentsCount: number;
  firstDue: Date;
  dueDates?: Date[];
}

/** Create the fee plan inside the caller's transaction (registration — M4: same transaction as enrollment). */
export async function createFeePlanTx(tx: Tx, ctx: UserCtx, input: FeePlanInput) {
  const settings = await getSettings(tx);
  const pct = discountPercent(input.listPrice, input.discountType, input.discountValue);
  if (input.discountType !== 'NONE' && pct > 0 && !input.discountReason?.trim()) throw new DomainError('reasonRequired');
  const needsApproval = pct > settings['discount.maxWithoutApprovalPercent'];
  const net = input.listPrice - discountAmount(input.listPrice, input.discountType, input.discountValue);
  // D9: pending discounts don't reduce dues until a manager approves.
  const billable = needsApproval ? input.listPrice : net;
  const count = input.planType === 'FULL' ? 1 : input.installmentsCount;
  const plan = await tx.feePlan.create({
    data: {
      enrollmentId: input.enrollmentId,
      listPrice: input.listPrice,
      discountType: input.discountType,
      discountValue: input.discountType === 'NONE' ? 0 : Math.round(input.discountValue),
      discountReason: input.discountReason?.trim() || null,
      discountStatus: input.discountType === 'NONE' || pct === 0 ? 'NONE' : needsApproval ? 'PENDING' : 'APPROVED',
      netAmount: billable,
      planType: input.planType,
      installmentsCount: count,
      createdById: ctx.user.id,
      installments: { create: splitInstallments(billable, count, input.firstDue, input.dueDates).map((i) => ({ number: i.number, dueDate: i.dueDate, amount: i.amount })) },
    },
    include: { installments: true },
  });
  if (input.discountType !== 'NONE' && pct > 0) {
    await audit(tx, { actor: ctx.user, module: 'payments', action: needsApproval ? 'discount.requested' : 'discount.applied', entityType: 'FeePlan', entityId: plan.id, after: { listPrice: input.listPrice, discountType: input.discountType, discountValue: input.discountValue, percent: Math.round(pct * 100) / 100, net }, reason: input.discountReason, meta: ctx.meta });
  }
  return { plan, needsApproval };
}

/** Next gapless receipt number for (academy, branch, year) — row lock serializes concurrent payments (M12 AC). */
async function nextReceipt(tx: Tx, academyId: string, branchId: string, branchCode: string, year: number) {
  await tx.$executeRaw`INSERT INTO "ReceiptSequence" ("academyId", "branchId", "year", "last") VALUES (${academyId}, ${branchId}, ${year}, 0) ON CONFLICT DO NOTHING`;
  const rows = await tx.$queryRaw<{ last: number }[]>`SELECT "last" FROM "ReceiptSequence" WHERE "academyId" = ${academyId} AND "branchId" = ${branchId} AND "year" = ${year} FOR UPDATE`;
  const next = Number(rows[0].last) + 1;
  await tx.$executeRaw`UPDATE "ReceiptSequence" SET "last" = ${next} WHERE "academyId" = ${academyId} AND "branchId" = ${branchId} AND "year" = ${year}`;
  return receiptNumber(branchCode, year, next);
}

async function refreshInstallments(tx: Tx, feePlanId: string) {
  const list = await tx.installment.findMany({ where: { feePlanId } });
  for (const i of list) {
    const status = installmentStatus({ amount: i.amount, paidAmount: i.paidAmount, dueDate: i.dueDate, waived: i.status === 'WAIVED' });
    if (status !== i.status) await tx.installment.update({ where: { id: i.id }, data: { status } });
  }
}

export interface RecordPaymentInput {
  feePlanId: string;
  amount: number; // minor units
  method: PaymentMethod;
  reference?: string;
  paidAt?: Date;
  installmentId?: string;
  idempotencyKey?: string;
}

/** Record a payment (+ allocation + receipt) inside an existing transaction (used by the registration wizard). */
export async function recordPaymentTx(tx: Tx, ctx: UserCtx, input: RecordPaymentInput) {
  const plan = await tx.feePlan.findFirst({
    where: { AND: [scopeWhere(ctx.user, 'payments', 'feePlan'), { id: input.feePlanId }] },
    include: { installments: { orderBy: { number: 'asc' } }, enrollment: { include: { student: { include: { homeBranch: true } } } } },
  });
  if (!plan) throw new NotFoundError();
  let allocations;
  try {
    allocations = allocatePayment(input.amount, plan.installments, input.installmentId);
  } catch (e) {
    throw new DomainError((e as Error).message === 'exceedsRemaining' ? 'paymentExceedsRemaining' : 'validation');
  }
  // D6: receipt series follows the recording receptionist's branch, else the student's home branch.
  const branch = ctx.user.role === 'RECEPTIONIST' && ctx.user.branchId ? await tx.branch.findFirstOrThrow({ where: { id: ctx.user.branchId } }) : plan.enrollment.student.homeBranch;
  const paidAt = input.paidAt ?? new Date();
  const number = await nextReceipt(tx, ctx.academyId, branch.id, branch.code, paidAt.getUTCFullYear());
  const payment = await tx.payment.create({
    data: {
      feePlanId: plan.id,
      installmentId: input.installmentId ?? allocations[0]?.installmentId ?? null,
      amount: input.amount,
      method: input.method,
      reference: input.reference?.trim() || null,
      paidAt,
      recordedById: ctx.user.id,
      branchId: branch.id,
      allocations: { create: allocations },
      receipt: { create: { number } },
    },
    include: { receipt: true },
  });
  for (const a of allocations) await tx.installment.update({ where: { id: a.installmentId }, data: { paidAmount: { increment: a.amount } } });
  await refreshInstallments(tx, plan.id);
  await audit(tx, { actor: ctx.user, module: 'payments', action: 'payment.record', entityType: 'Payment', entityId: payment.id, after: { amount: input.amount, method: input.method, receipt: number, allocations }, meta: ctx.meta });
  await notify(tx, { userId: plan.enrollment.student.userId, type: 'payment.received', title: number, data: { amount: input.amount, receipt: number } });
  return { paymentId: payment.id, receiptNumber: number, receiptId: payment.receipt!.id };
}

export async function recordPayment(ctx: UserCtx, input: RecordPaymentInput) {
  assertCan(ctx.user, 'payments', 'record');
  return ctx.tx((tx) => withIdempotency(tx, input.idempotencyKey, 'payments.record', () => recordPaymentTx(tx, ctx, input)), );
}

/** Void instead of delete (M12): reason required, audited, allocations reversed, receipt kept (marked VOID). */
export async function voidPayment(ctx: UserCtx, input: { paymentId: string; reason: string }) {
  assertCan(ctx.user, 'payments', 'update');
  if (input.reason.trim().length < 3) throw new DomainError('reasonRequired');
  return ctx.tx(async (tx) => {
    const p = await tx.payment.findFirst({ where: { AND: [scopeWhere(ctx.user, 'payments', 'payment'), { id: input.paymentId }] }, include: { allocations: true, receipt: true } });
    if (!p) throw new NotFoundError();
    if (p.voidedAt) throw new DomainError('alreadyVoided', {}, 409);
    await tx.payment.update({ where: { id: p.id }, data: { voidedAt: new Date(), voidReason: input.reason.trim(), voidedById: ctx.user.id } });
    for (const a of p.allocations) await tx.installment.update({ where: { id: a.installmentId }, data: { paidAmount: { decrement: a.amount } } });
    await refreshInstallments(tx, p.feePlanId);
    await audit(tx, { actor: ctx.user, module: 'payments', action: 'payment.void', entityType: 'Payment', entityId: p.id, before: { amount: p.amount, receipt: p.receipt?.number }, after: { voided: true }, reason: input.reason, meta: ctx.meta });
  });
}

/** Manager/Admin approve or reject a pending discount. The requester can't decide their own (docs/02 §5). */
export async function decideDiscount(ctx: UserCtx, input: { feePlanId: string; approve: boolean; comment?: string }) {
  assertCan(ctx.user, 'payments', 'approve');
  if (ctx.user.role !== 'MANAGER' && ctx.user.role !== 'ADMIN') throw new ForbiddenError();
  return ctx.tx(async (tx) => {
    const plan = await tx.feePlan.findFirst({ where: { AND: [scopeWhere(ctx.user, 'payments', 'feePlan'), { id: input.feePlanId }] }, include: { installments: { orderBy: { number: 'asc' } }, enrollment: { include: { student: true } } } });
    if (!plan) throw new NotFoundError();
    if (plan.discountStatus !== 'PENDING') throw new DomainError('invalidTransition', { from: plan.discountStatus, to: input.approve ? 'APPROVED' : 'REJECTED' }, 409);
    assertNotSelfApproval(ctx.user, plan.createdById);
    if (input.approve) {
      const net = plan.listPrice - discountAmount(plan.listPrice, plan.discountType as DiscountType, plan.discountValue);
      const cut = plan.netAmount - net;
      let amounts;
      try {
        amounts = reduceFromEnd(plan.installments, cut);
      } catch {
        throw new DomainError('discountExceedsUnpaid', {}, 409);
      }
      for (const a of amounts) await tx.installment.update({ where: { id: a.id }, data: { amount: a.amount } });
      await tx.feePlan.update({ where: { id: plan.id }, data: { discountStatus: 'APPROVED', discountApprovedById: ctx.user.id, netAmount: net, version: { increment: 1 } } });
      await refreshInstallments(tx, plan.id);
    } else {
      await tx.feePlan.update({ where: { id: plan.id }, data: { discountStatus: 'REJECTED', discountApprovedById: ctx.user.id, version: { increment: 1 } } });
    }
    await audit(tx, { actor: ctx.user, module: 'payments', action: input.approve ? 'discount.approved' : 'discount.rejected', entityType: 'FeePlan', entityId: plan.id, before: { status: 'PENDING', net: plan.netAmount }, after: { status: input.approve ? 'APPROVED' : 'REJECTED' }, reason: input.comment, meta: ctx.meta });
    if (plan.createdById) await notify(tx, { userId: plan.createdById, type: input.approve ? 'discount.approved' : 'discount.rejected', title: plan.id });
  });
}

/** Dues of one student (receptionist own branch / student self / ALL roles). */
export async function studentDues(ctx: UserCtx, studentId?: string) {
  assertCan(ctx.user, 'payments', 'view');
  const sid = ctx.user.role === 'STUDENT' ? ctx.user.studentId : studentId;
  const plans = await ctx.db.feePlan.findMany({
    where: { AND: [scopeWhere(ctx.user, 'payments', 'feePlan'), sid ? { enrollment: { studentId: sid } } : {}] },
    include: {
      installments: { orderBy: { number: 'asc' } },
      payments: { orderBy: { paidAt: 'desc' }, include: { receipt: true }, take: 100 },
      enrollment: { include: { group: { select: { code: true, level: { select: { nameAr: true, nameEn: true, program: { select: { nameAr: true, nameEn: true } } } } } } } },
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  return plans.map((p) => {
    const paid = p.installments.reduce((s, i) => s + i.paidAmount, 0);
    const due = p.installments.reduce((s, i) => s + i.amount, 0);
    return { ...p, paid, due, remaining: due - paid };
  });
}

export async function listPayments(ctx: UserCtx, f: { branchId?: string; from?: Date; to?: Date; method?: PaymentMethod; cursor?: string; take?: number }) {
  assertCan(ctx.user, 'payments', 'view');
  const take = Math.min(f.take ?? 25, 100);
  const rows = await ctx.db.payment.findMany({
    where: {
      AND: [
        scopeWhere(ctx.user, 'payments', 'payment'),
        f.branchId ? { branchId: f.branchId } : {},
        f.method ? { method: f.method } : {},
        f.from || f.to ? { paidAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lt: f.to } : {}) } } : {},
        afterCursor(decodeCursor(f.cursor)),
      ],
    },
    include: { receipt: true, branch: { select: { code: true } }, feePlan: { include: { enrollment: { include: { student: { select: { nameAr: true, nameEn: true, studentCode: true } }, group: { select: { code: true } } } } } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: take + 1,
  });
  return toPage(rows, take);
}

/** Overdue installments (receptionist own branch / ALL) with aging and contact. */
export async function listOverdue(ctx: UserCtx, f: { branchId?: string; take?: number } = {}) {
  assertCan(ctx.user, 'payments', 'view');
  return ctx.db.installment.findMany({
    where: { AND: [scopeWhere(ctx.user, 'payments', 'installment'), { status: { in: ['OVERDUE', 'PARTIAL', 'PENDING'] }, dueDate: { lt: new Date() } }, f.branchId ? { feePlan: { enrollment: { student: { homeBranchId: f.branchId } } } } : {}] },
    include: { feePlan: { include: { enrollment: { include: { student: { include: { user: { select: { phone: true } } } }, group: { select: { code: true } } } } } } },
    orderBy: { dueDate: 'asc' },
    take: Math.min(f.take ?? 50, 200),
  });
}

/** Daily cash (M12): per receptionist per day by method, own branch for receptionists. Voided excluded. */
export async function dailyCash(ctx: UserCtx, day: Date, tz: string) {
  assertCan(ctx.user, 'payments', 'view');
  const { zonedTimeToUtc } = await import('@/lib/format');
  const y = day.getUTCFullYear(), m = day.getUTCMonth() + 1, d = day.getUTCDate();
  const from = zonedTimeToUtc(y, m, d, '00:00', tz);
  const to = new Date(from.getTime() + 86400_000);
  const rows = await ctx.db.payment.groupBy({
    by: ['recordedById', 'method'],
    where: { AND: [scopeWhere(ctx.user, 'payments', 'payment'), { voidedAt: null, paidAt: { gte: from, lt: to } }] },
    _sum: { amount: true },
    _count: true,
  });
  return rows.map((r) => ({ recordedById: r.recordedById, method: r.method, total: r._sum.amount ?? 0, count: r._count }));
}

export async function addFollowUp(ctx: UserCtx, input: { studentId: string; installmentId?: string; note: string }) {
  assertCan(ctx.user, 'payments', 'update');
  const st = await ctx.db.studentProfile.findFirst({ where: { AND: [scopeWhere(ctx.user, 'users', 'student'), { id: input.studentId }] } });
  if (!st) throw new NotFoundError();
  return ctx.db.followUpNote.create({ data: { studentId: st.id, installmentId: input.installmentId ?? null, note: input.note.slice(0, 1000), createdById: ctx.user.id } });
}

/**
 * Daily finance job (per academy): recompute statuses (OVERDUE), send reminders 3 days before, on, and 3 days
 * after the due date. Idempotent via Installment.remindersSent.
 */
export async function runFinanceDaily(academyId: string, now = new Date()) {
  const db = tenantDb(academyId);
  const horizon = new Date(now.getTime() + 4 * 86400_000);
  const open = await db.installment.findMany({
    where: { academyId, status: { in: ['PENDING', 'PARTIAL', 'OVERDUE'] }, dueDate: { lt: horizon } },
    include: { feePlan: { include: { enrollment: { include: { student: { select: { userId: true, homeBranchId: true } } } } } } },
    take: 5000,
  });
  let reminders = 0;
  for (const i of open) {
    const status = installmentStatus({ amount: i.amount, paidAmount: i.paidAmount, dueDate: i.dueDate }, now);
    const days = Math.floor((now.getTime() - i.dueDate.getTime()) / 86400_000);
    const kind = days === -3 ? 'before3' : days === 0 ? 'due' : days === 3 ? 'after3' : null;
    const sent = (i.remindersSent as string[]) ?? [];
    await tenantTx(academyId, async (tx) => {
      if (status !== i.status) await tx.installment.update({ where: { id: i.id }, data: { status } });
      if (kind && !sent.includes(kind)) {
        await tx.installment.update({ where: { id: i.id }, data: { remindersSent: [...sent, kind] } });
        const st = i.feePlan.enrollment.student;
        await notify(tx, { userId: st.userId, type: `installment.${kind}`, title: `installment.${kind}`, channels: ['inApp', 'sms'], data: { amount: i.amount - i.paidAmount } });
        const recs = await tx.user.findMany({ where: { role: 'RECEPTIONIST', branchId: st.homeBranchId, isActive: true }, select: { id: true }, take: 20 });
        for (const r of recs) await notify(tx, { userId: r.id, type: `installment.${kind}`, title: `installment.${kind}`, data: { installmentId: i.id } });
        reminders++;
      }
    });
  }
  return { checked: open.length, reminders };
}

handlers['finance.daily'] = async (p) => void (await runFinanceDaily(p.academyId));

export type { Prisma };

/** Transfer support (M5): the fee plan follows the student to the new enrollment. Called inside the caller's tx. */
export async function moveFeePlanTx(tx: Tx, feePlanId: string, toEnrollmentId: string) {
  await tx.feePlan.update({ where: { id: feePlanId }, data: { enrollmentId: toEnrollmentId, version: { increment: 1 } } });
}

/** Receipt for printing (scoped: receptionist own branch, student own, ALL roles any). */
export async function getReceipt(ctx: UserCtx, receiptId: string) {
  assertCan(ctx.user, 'payments', 'view');
  const r = await ctx.db.receipt.findFirst({
    where: { id: receiptId, payment: scopeWhere(ctx.user, 'payments', 'payment') },
    include: {
      payment: {
        include: {
          branch: true,
          allocations: { include: { installment: { select: { number: true } } } },
          feePlan: {
            include: {
              installments: true,
              enrollment: { include: { student: true, group: { include: { level: { include: { program: true } } } } } },
            },
          },
        },
      },
    },
  });
  if (!r) throw new NotFoundError();
  const recorder = await ctx.db.user.findFirst({ where: { id: r.payment.recordedById }, include: { staffProfile: true } });
  const inst = r.payment.feePlan.installments;
  const remaining = inst.reduce((s, i) => s + i.amount - i.paidAmount, 0);
  return { receipt: r, cashier: recorder?.staffProfile ?? null, remaining };
}
