/**
 * Scope layer (docs/02 §2): turns (user, module) into a Prisma `where` fragment per entity.
 * Repositories merge this into EVERY query — pages never build their own access filters.
 *
 * If the user has no grant for the module, `scopeWhere` throws NotFoundError (D3).
 */
import type { Prisma } from '@prisma/client';
import { NotFoundError, scopeOf, type Module, type Scope, type SessionUser } from './permissions';

type U = Pick<SessionUser, 'id' | 'academyId' | 'role' | 'branchId' | 'supervisesAll' | 'studentId'>;

export type Entity =
  | 'branch'
  | 'room'
  | 'user'
  | 'student'
  | 'instructor'
  | 'program'
  | 'level'
  | 'group'
  | 'session'
  | 'enrollment'
  | 'registrationRequest'
  | 'feePlan'
  | 'installment'
  | 'payment'
  | 'certificate'
  | 'gradeEntry'
  | 'gradeBatch'
  | 'content'
  | 'assignment'
  | 'exam'
  | 'finalProjectSubmission'
  | 'kpiResult'
  | 'surveyRound'
  | 'roomBooking'
  | 'attendance';

/** Impossible filter — matches nothing. */
const NONE = { id: '__none__' } as const;

function supervisedInstructor(u: U): Prisma.UserWhereInput {
  return u.supervisesAll
    ? { role: 'INSTRUCTOR' }
    : { role: 'INSTRUCTOR', instructorProfile: { supervisorId: u.id } };
}

export function groupWhere(u: U, scope: Exclude<Scope, 'PLATFORM'>): Prisma.GroupWhereInput {
  switch (scope) {
    case 'ALL':
      return {};
    case 'BRANCH':
      // D5: own branch + online groups (any owning branch) are visible for placement
      return u.branchId ? { OR: [{ branchId: u.branchId }, { deliveryMode: 'ONLINE' }] } : NONE;
    case 'SUPERVISED':
      return u.supervisesAll ? {} : { instructor: supervisedInstructor(u) };
    case 'OWN_GROUPS':
      return { instructorId: u.id };
    case 'SELF':
      return u.studentId ? { enrollments: { some: { studentId: u.studentId } } } : NONE;
  }
}

function studentWhere(u: U, scope: Exclude<Scope, 'PLATFORM'>): Prisma.StudentProfileWhereInput {
  switch (scope) {
    case 'ALL':
      return {};
    case 'BRANCH':
      return u.branchId ? { homeBranchId: u.branchId } : NONE;
    case 'SUPERVISED':
    case 'OWN_GROUPS':
      return { enrollments: { some: { group: groupWhere(u, scope) } } };
    case 'SELF':
      return u.studentId ? { id: u.studentId } : NONE;
  }
}

function enrollmentWhere(u: U, scope: Exclude<Scope, 'PLATFORM'>): Prisma.EnrollmentWhereInput {
  switch (scope) {
    case 'ALL':
      return {};
    case 'BRANCH':
      return u.branchId ? { OR: [{ student: { homeBranchId: u.branchId } }, { group: { branchId: u.branchId } }] } : NONE;
    case 'SELF':
      return u.studentId ? { studentId: u.studentId } : NONE;
    default:
      return { group: groupWhere(u, scope) };
  }
}

function sessionWhere(u: U, scope: Exclude<Scope, 'PLATFORM'>): Prisma.SessionWhereInput {
  switch (scope) {
    case 'ALL':
      return {};
    case 'OWN_GROUPS':
      // own groups, plus sessions they substitute on
      return { OR: [{ group: { instructorId: u.id } }, { instructorId: u.id }] };
    case 'BRANCH':
      return { group: groupWhere(u, scope) };
    case 'SELF':
      return u.studentId
        ? { group: { enrollments: { some: { studentId: u.studentId, status: { in: ['ACTIVE', 'COMPLETED'] } } } } }
        : NONE;
    default:
      return { group: groupWhere(u, scope) };
  }
}

function feePlanWhere(u: U, scope: Exclude<Scope, 'PLATFORM'>): Prisma.FeePlanWhereInput {
  switch (scope) {
    case 'ALL':
      return {};
    case 'BRANCH':
    case 'SELF':
      return { enrollment: enrollmentWhere(u, scope) };
    default:
      return NONE;
  }
}

const now = () => new Date();

/**
 * Build a where-fragment for `entity` under the user's grant for `module`.
 * Generic return type keeps call sites terse: `prisma.group.findMany({ where: { AND: [scopeWhere(...), filters] } })`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function scopeWhere(u: U, module: Module, entity: Entity): any {
  const scope = scopeOf(u, module);
  if (!scope || scope === 'PLATFORM') throw new NotFoundError();
  if (!u.academyId) throw new NotFoundError();
  // Layer 1 of tenant isolation: every fragment is AND-ed with the user's academy (docs/15 §4).
  return { AND: [{ academyId: u.academyId }, entityWhere(u, scope, entity)] };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function entityWhere(u: U, scope: Exclude<Scope, 'PLATFORM'>, entity: Entity): any {
  switch (entity) {
    case 'branch':
      return scope === 'BRANCH' ? (u.branchId ? { id: u.branchId } : NONE) : scope === 'ALL' ? {} : NONE;
    case 'room':
      return scope === 'BRANCH' ? (u.branchId ? { branchId: u.branchId } : NONE) : scope === 'ALL' ? {} : NONE;
    case 'roomBooking':
      return scope === 'BRANCH' ? (u.branchId ? { room: { branchId: u.branchId } } : NONE) : scope === 'ALL' ? {} : NONE;
    case 'user':
      if (scope === 'ALL') return {};
      if (scope === 'BRANCH') return u.branchId ? { role: 'STUDENT', studentProfile: { homeBranchId: u.branchId } } : NONE;
      if (scope === 'SELF') return { id: u.id };
      return NONE;
    case 'instructor':
      if (scope === 'ALL') return { role: 'INSTRUCTOR' };
      if (scope === 'SUPERVISED') return supervisedInstructor(u);
      if (scope === 'SELF' || scope === 'OWN_GROUPS') return { id: u.id };
      return NONE;
    case 'student':
      return studentWhere(u, scope);
    case 'program':
      if (scope === 'ALL') return {};
      return { levels: { some: { groups: { some: groupWhere(u, scope) } } } };
    case 'level':
      if (scope === 'ALL') return {};
      return { groups: { some: groupWhere(u, scope) } };
    case 'group':
      return groupWhere(u, scope);
    case 'session':
      return sessionWhere(u, scope);
    case 'enrollment':
      return enrollmentWhere(u, scope);
    case 'attendance':
      if (scope === 'SELF') return u.studentId ? { enrollment: { studentId: u.studentId } } : NONE;
      return { enrollment: enrollmentWhere(u, scope) };
    case 'registrationRequest':
      if (scope === 'ALL') return {};
      if (scope === 'BRANCH') return u.branchId ? { preferredBranchId: u.branchId } : NONE;
      if (scope === 'SELF') return u.studentId ? { studentId: u.studentId } : NONE;
      return NONE;
    case 'feePlan':
      return feePlanWhere(u, scope);
    case 'installment':
      return scope === 'ALL' ? {} : { feePlan: feePlanWhere(u, scope) };
    case 'payment':
      if (scope === 'ALL') return {};
      if (scope === 'BRANCH')
        return u.branchId ? { OR: [{ branchId: u.branchId }, { feePlan: feePlanWhere(u, scope) }] } : NONE;
      return { feePlan: feePlanWhere(u, scope) };
    case 'certificate':
      if (scope === 'SELF') return u.studentId ? { enrollment: { studentId: u.studentId }, status: { in: ['ISSUED', 'HANDED_OVER', 'REVOKED'] } } : NONE;
      return { enrollment: enrollmentWhere(u, scope) };
    case 'gradeEntry':
      // Students only ever see APPROVED grades (segregation of duties)
      if (scope === 'SELF') return u.studentId ? { studentId: u.studentId, status: 'APPROVED' } : NONE;
      return { group: groupWhere(u, scope) };
    case 'gradeBatch':
      if (scope === 'SELF') return NONE;
      return { group: groupWhere(u, scope) };
    case 'content':
      // Students: APPROVED + released + ACTIVE enrollment in that group
      if (scope === 'SELF')
        return u.studentId
          ? {
              status: 'APPROVED',
              releaseAt: { lte: now() },
              group: { enrollments: { some: { studentId: u.studentId, status: 'ACTIVE' } } },
            }
          : NONE;
      return { group: groupWhere(u, scope) };
    case 'assignment':
    case 'exam':
      if (scope === 'SELF')
        return u.studentId
          ? { status: { in: ['PUBLISHED', 'CLOSED'] }, group: { enrollments: { some: { studentId: u.studentId, status: { in: ['ACTIVE', 'COMPLETED'] } } } } }
          : NONE;
      return { group: groupWhere(u, scope) };
    case 'finalProjectSubmission':
      if (scope === 'SELF') return u.studentId ? { studentId: u.studentId } : NONE;
      return { group: groupWhere(u, scope) };
    case 'kpiResult':
      if (scope === 'ALL') return {};
      if (scope === 'SELF') return { instructorId: u.id, publishedAt: { not: null } };
      if (scope === 'SUPERVISED') return u.supervisesAll ? {} : { instructor: supervisedInstructor(u) };
      return NONE;
    case 'surveyRound':
      if (scope === 'SELF') return u.role === 'STUDENT' ? (u.studentId ? { group: { enrollments: { some: { studentId: u.studentId } } } } : NONE) : { group: { instructorId: u.id } };
      return { group: groupWhere(u, scope) };
  }
}

/** Throws NotFound if the record is not within scope. Use for by-id reads before mutations. */
export function ensureFound<T>(row: T | null | undefined): T {
  if (!row) throw new NotFoundError();
  return row;
}
