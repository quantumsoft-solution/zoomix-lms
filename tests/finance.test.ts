import { describe, expect, it } from 'vitest';
import { allocatePayment, discountAmount, discountPercent, receiptNumber, reduceFromEnd, splitInstallments } from '@/server/finance/money';

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe('M12 money helpers', () => {
  it('discounts in minor units', () => {
    expect(discountAmount(450000, 'PERCENT', 10)).toBe(45000);
    expect(discountAmount(450000, 'FIXED', 50000)).toBe(50000);
    expect(discountAmount(450000, 'FIXED', 999999999)).toBe(450000);
    expect(discountPercent(450000, 'FIXED', 90000)).toBe(20);
  });
  it('splits installments: sums exactly, remainder first, monthly, clamps month end', () => {
    const s = splitInstallments(405000, 3, d('2027-01-31'));
    expect(s.map((x) => x.amount)).toEqual([135000, 135000, 135000]);
    const r = splitInstallments(100001, 3, d('2027-01-31'));
    expect(r.reduce((a, b) => a + b.amount, 0)).toBe(100001);
    expect(r[0].amount).toBeGreaterThan(r[1].amount);
    expect(r.map((x) => x.dueDate.toISOString().slice(0, 10))).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
  });
  it('allocates oldest first, preferred first, never over remaining', () => {
    const inst = [
      { id: 'a', number: 1, dueDate: d('2027-01-01'), amount: 1000, paidAmount: 1000 },
      { id: 'b', number: 2, dueDate: d('2027-02-01'), amount: 1000, paidAmount: 200 },
      { id: 'c', number: 3, dueDate: d('2027-03-01'), amount: 1000, paidAmount: 0 },
    ];
    expect(allocatePayment(1000, inst)).toEqual([{ installmentId: 'b', amount: 800 }, { installmentId: 'c', amount: 200 }]);
    expect(allocatePayment(500, inst, 'c')).toEqual([{ installmentId: 'c', amount: 500 }]);
    expect(() => allocatePayment(1801, inst)).toThrow('exceedsRemaining');
    expect(() => allocatePayment(0, inst)).toThrow();
  });
  it('reduces unpaid amounts from the end (approved discount after creation)', () => {
    const inst = [
      { id: 'a', number: 1, dueDate: d('2027-01-01'), amount: 1000, paidAmount: 1000 },
      { id: 'b', number: 2, dueDate: d('2027-02-01'), amount: 1000, paidAmount: 0 },
      { id: 'c', number: 3, dueDate: d('2027-03-01'), amount: 1000, paidAmount: 0 },
    ];
    expect(reduceFromEnd(inst, 1500).map((x) => x.amount)).toEqual([1000, 500, 0]);
    expect(() => reduceFromEnd(inst, 2500)).toThrow('discountExceedsUnpaid');
  });
  it('receipt number format', () => expect(receiptNumber('NC', 2026, 123)).toBe('RCP-NC-2026-000123'));
});
