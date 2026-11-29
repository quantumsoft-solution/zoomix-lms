/**
 * State machines (docs/04 §15) as pure transition tables. Services call `assertTransition` before writing.
 */
import { DomainError } from '../core/errors';

type Table<S extends string> = Record<S, readonly S[]>;

export const CONTENT: Table<'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED'> = {
  DRAFT: ['PENDING'],
  PENDING: ['APPROVED', 'REJECTED'],
  APPROVED: [],
  REJECTED: ['DRAFT'],
};

export const GRADE: Table<'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'RETURNED'> = {
  DRAFT: ['SUBMITTED'],
  SUBMITTED: ['APPROVED', 'RETURNED'],
  APPROVED: [],
  RETURNED: ['DRAFT'],
};

export const FINAL_PROJECT: Table<'NOT_SUBMITTED' | 'SUBMITTED' | 'EVALUATED' | 'APPROVED' | 'RETURNED'> = {
  NOT_SUBMITTED: ['SUBMITTED'],
  SUBMITTED: ['SUBMITTED', 'EVALUATED'], // resubmit until evaluated (new version)
  EVALUATED: ['APPROVED', 'RETURNED'],
  APPROVED: [],
  RETURNED: ['SUBMITTED'],
};

export const CERTIFICATE: Table<'ELIGIBLE' | 'NOMINATED' | 'APPROVED' | 'REJECTED' | 'ISSUED' | 'HANDED_OVER' | 'REVOKED'> = {
  ELIGIBLE: ['NOMINATED'],
  NOMINATED: ['APPROVED', 'REJECTED'],
  APPROVED: ['ISSUED'],
  REJECTED: [],
  ISSUED: ['HANDED_OVER', 'REVOKED'],
  HANDED_OVER: ['REVOKED'],
  REVOKED: [],
};

export const SESSION: Table<'SCHEDULED' | 'HELD' | 'CANCELLED' | 'MAKEUP'> = {
  SCHEDULED: ['HELD', 'CANCELLED'],
  MAKEUP: ['HELD', 'CANCELLED'], // D8: a makeup behaves like SCHEDULED
  HELD: [],
  CANCELLED: [],
};

export const GROUP: Table<'PLANNED' | 'OPEN' | 'RUNNING' | 'COMPLETED' | 'CANCELLED'> = {
  PLANNED: ['OPEN', 'CANCELLED'],
  OPEN: ['RUNNING', 'CANCELLED'],
  RUNNING: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

export const REGISTRATION_REQUEST: Table<'NEW' | 'CONTACTED' | 'PLACEMENT_SCHEDULED' | 'ACCEPTED' | 'ENROLLED' | 'REJECTED' | 'CANCELLED'> = {
  NEW: ['CONTACTED', 'PLACEMENT_SCHEDULED', 'ACCEPTED', 'REJECTED', 'CANCELLED'],
  CONTACTED: ['PLACEMENT_SCHEDULED', 'ACCEPTED', 'REJECTED', 'CANCELLED'],
  PLACEMENT_SCHEDULED: ['ACCEPTED', 'REJECTED', 'CANCELLED'],
  ACCEPTED: ['ENROLLED', 'CANCELLED'],
  ENROLLED: [],
  REJECTED: [],
  CANCELLED: [],
};

export function canTransition<S extends string>(table: Table<S>, from: S, to: S): boolean {
  return (table[from] ?? []).includes(to);
}

export function assertTransition<S extends string>(table: Table<S>, from: S, to: S) {
  if (!canTransition(table, from, to)) throw new DomainError('invalidTransition', { from, to }, 409);
}

/** Installment status is derived, never transitioned by hand (docs/04 §15). */
export function installmentStatus(i: { amount: number; paidAmount: number; dueDate: Date; waived?: boolean }, now = new Date()) {
  if (i.waived) return 'WAIVED' as const;
  if (i.paidAmount >= i.amount) return 'PAID' as const;
  if (i.dueDate.getTime() < now.getTime()) return 'OVERDUE' as const;
  if (i.paidAmount > 0) return 'PARTIAL' as const;
  return 'PENDING' as const;
}
