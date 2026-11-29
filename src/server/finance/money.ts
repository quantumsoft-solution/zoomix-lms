/**
 * Pure finance helpers (M12). Money = integer minor units (piasters). No floats leave this file.
 */
export type DiscountType = 'NONE' | 'PERCENT' | 'FIXED';

export function discountAmount(listPrice: number, type: DiscountType, value: number): number {
  if (type === 'PERCENT') return Math.round((listPrice * Math.min(100, Math.max(0, value))) / 100);
  if (type === 'FIXED') return Math.min(listPrice, Math.max(0, Math.round(value)));
  return 0;
}

/** Effective discount percent (for the approval threshold), 0..100 */
export function discountPercent(listPrice: number, type: DiscountType, value: number): number {
  if (listPrice <= 0) return 0;
  return (discountAmount(listPrice, type, value) / listPrice) * 100;
}

const addMonthsUtc = (d: Date, m: number) => {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m, 1));
  const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
  x.setUTCDate(Math.min(d.getUTCDate(), last));
  return x;
};

export interface PlannedInstallment {
  number: number;
  dueDate: Date;
  amount: number;
}

/**
 * Split `total` into `count` monthly installments starting at `firstDue`. Equal parts rounded down to whole
 * pounds (100 piasters); the remainder goes to the FIRST installment (collected up front).
 */
export function splitInstallments(total: number, count: number, firstDue: Date, dueDates?: Date[]): PlannedInstallment[] {
  if (count < 1 || !Number.isInteger(count)) throw new Error('count');
  if (total < 0) throw new Error('total');
  const base = Math.floor(total / count / 100) * 100;
  const rest = total - base * count;
  return Array.from({ length: count }, (_, i) => ({
    number: i + 1,
    dueDate: dueDates?.[i] ?? addMonthsUtc(firstDue, i),
    amount: i === 0 ? base + rest : base,
  }));
}

export interface OpenInstallment {
  id: string;
  number: number;
  dueDate: Date;
  amount: number;
  paidAmount: number;
}

/**
 * Allocate a payment: the chosen installment first (if any), then oldest due first. Returns allocations.
 * Throws if amount exceeds the total remaining (M12: payment ≤ remaining).
 */
export function allocatePayment(amount: number, installments: OpenInstallment[], preferredId?: string | null) {
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('amount');
  const remaining = installments.reduce((s, i) => s + Math.max(0, i.amount - i.paidAmount), 0);
  if (amount > remaining) throw new Error('exceedsRemaining');
  const ordered = [...installments].sort((a, b) => (a.id === preferredId ? -1 : b.id === preferredId ? 1 : a.dueDate.getTime() - b.dueDate.getTime() || a.number - b.number));
  const out: { installmentId: string; amount: number }[] = [];
  let left = amount;
  for (const i of ordered) {
    if (left <= 0) break;
    const open = i.amount - i.paidAmount;
    if (open <= 0) continue;
    const take = Math.min(open, left);
    out.push({ installmentId: i.id, amount: take });
    left -= take;
  }
  return out;
}

/** Reduce unpaid amounts from the LAST installment backwards by `delta` (discount approved after creation). */
export function reduceFromEnd(installments: OpenInstallment[], delta: number) {
  const out = installments.map((i) => ({ id: i.id, amount: i.amount }));
  let left = delta;
  for (let k = installments.length - 1; k >= 0 && left > 0; k--) {
    const room = installments[k].amount - installments[k].paidAmount;
    const cut = Math.min(room, left);
    out[k].amount -= cut;
    left -= cut;
  }
  if (left > 0) throw new Error('discountExceedsUnpaid');
  return out;
}

/** Arabic receipt number format: RCP-{branchCode}-{yyyy}-{seq 6} */
export const receiptNumber = (branchCode: string, year: number, seq: number) => `RCP-${branchCode}-${year}-${String(seq).padStart(6, '0')}`;
