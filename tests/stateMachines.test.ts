import { describe, expect, it } from 'vitest';
import { assertTransition, canTransition, CERTIFICATE, CONTENT, FINAL_PROJECT, GRADE, GROUP, installmentStatus, REGISTRATION_REQUEST, SESSION } from '@/server/state/machines';

const allowed = <S extends string>(t: Record<S, readonly S[]>) => Object.entries(t).flatMap(([f, tos]) => (tos as S[]).map((to) => `${f}>${to}`)).sort();

describe('state machines (docs/04 §15)', () => {
  it('content: DRAFT → PENDING → (APPROVED | REJECTED → DRAFT)', () => {
    expect(allowed(CONTENT)).toEqual(['DRAFT>PENDING', 'PENDING>APPROVED', 'PENDING>REJECTED', 'REJECTED>DRAFT']);
  });
  it('grades: DRAFT → SUBMITTED → (APPROVED | RETURNED → DRAFT)', () => {
    expect(allowed(GRADE)).toEqual(['DRAFT>SUBMITTED', 'RETURNED>DRAFT', 'SUBMITTED>APPROVED', 'SUBMITTED>RETURNED']);
    expect(canTransition(GRADE, 'DRAFT', 'APPROVED')).toBe(false); // no skipping the checker
  });
  it('final project: … EVALUATED → (APPROVED | RETURNED → SUBMITTED)', () => {
    expect(canTransition(FINAL_PROJECT, 'EVALUATED', 'APPROVED')).toBe(true);
    expect(canTransition(FINAL_PROJECT, 'RETURNED', 'SUBMITTED')).toBe(true);
    expect(canTransition(FINAL_PROJECT, 'SUBMITTED', 'APPROVED')).toBe(false);
  });
  it('certificate: ELIGIBLE → NOMINATED → (APPROVED → ISSUED → HANDED_OVER | REJECTED); ISSUED → REVOKED', () => {
    expect(canTransition(CERTIFICATE, 'ELIGIBLE', 'APPROVED')).toBe(false);
    expect(canTransition(CERTIFICATE, 'NOMINATED', 'APPROVED')).toBe(true);
    expect(canTransition(CERTIFICATE, 'ISSUED', 'REVOKED')).toBe(true);
    expect(canTransition(CERTIFICATE, 'REJECTED', 'APPROVED')).toBe(false);
  });
  it('session & group & registration request', () => {
    expect(canTransition(SESSION, 'SCHEDULED', 'HELD')).toBe(true);
    expect(canTransition(SESSION, 'HELD', 'CANCELLED')).toBe(false);
    expect(canTransition(SESSION, 'MAKEUP', 'HELD')).toBe(true);
    expect(allowed(GROUP)).toEqual(['OPEN>CANCELLED', 'OPEN>RUNNING', 'PLANNED>CANCELLED', 'PLANNED>OPEN', 'RUNNING>CANCELLED', 'RUNNING>COMPLETED']);
    expect(canTransition(REGISTRATION_REQUEST, 'ACCEPTED', 'ENROLLED')).toBe(true);
    expect(canTransition(REGISTRATION_REQUEST, 'ENROLLED', 'NEW')).toBe(false);
  });
  it('assertTransition throws a DomainError', () => {
    expect(() => assertTransition(GROUP, 'COMPLETED', 'RUNNING')).toThrow('invalidTransition');
  });
  it('installment status is derived from payments + due date', () => {
    const now = new Date('2026-12-01T00:00:00Z');
    const due = (d: string) => new Date(`${d}T00:00:00Z`);
    expect(installmentStatus({ amount: 100, paidAmount: 100, dueDate: due('2026-11-01') }, now)).toBe('PAID');
    expect(installmentStatus({ amount: 100, paidAmount: 40, dueDate: due('2026-11-01') }, now)).toBe('OVERDUE');
    expect(installmentStatus({ amount: 100, paidAmount: 40, dueDate: due('2026-12-10') }, now)).toBe('PARTIAL');
    expect(installmentStatus({ amount: 100, paidAmount: 0, dueDate: due('2026-12-10') }, now)).toBe('PENDING');
    expect(installmentStatus({ amount: 100, paidAmount: 0, dueDate: due('2026-11-01'), waived: true }, now)).toBe('WAIVED');
  });
});
