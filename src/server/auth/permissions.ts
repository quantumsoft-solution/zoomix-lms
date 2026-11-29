/**
 * Permission matrix — single source of truth (docs/02-roles-permissions.md §4).
 * Pure module: no DB/Next imports so it can be unit-tested and used to build navigation.
 *
 * Absence of a module entry = "—" (no access: route hidden, API answers 404).
 * Fine-grained constraints that the matrix text implies (e.g. receptionist may only create STUDENT users,
 * a user can never approve their own submission) are enforced in services and covered by tests.
 */

/** Academy (tenant) roles — stored on User.role. */
export const ACADEMY_ROLES = ['ADMIN', 'MANAGER', 'HEAD_INSTRUCTOR', 'INSTRUCTOR', 'RECEPTIONIST', 'STUDENT'] as const;
export type AcademyRole = (typeof ACADEMY_ROLES)[number];
/** All roles incl. the platform owner (docs/02 §7). PLATFORM_ADMIN has no academy module grants. */
export const ROLES = [...ACADEMY_ROLES, 'PLATFORM_ADMIN'] as const;
export type Role = (typeof ROLES)[number];

export const MODULES = [
  'users',
  'branches',
  'programs',
  'registration',
  'groups',
  'schedule',
  'attendance',
  'content',
  'assessments',
  'finalProjects',
  'grades',
  'payments',
  'certificates',
  'communication',
  'reports',
  'kpis',
  'surveys',
  'settings',
  'audit', // split from "Settings & audit log" so Manager can have "View log" only (DECISIONS D21)
] as const;
export type Module = (typeof MODULES)[number];

export const ACTIONS = [
  'view',
  'create',
  'update',
  'delete',
  'approve',
  'reject',
  'record',
  'grade',
  'submit',
  'nominate',
  'issue',
  'print',
  'export',
  'assign',
  'book',
  'message',
] as const;
export type Action = (typeof ACTIONS)[number];

export type Scope = 'PLATFORM' | 'ALL' | 'BRANCH' | 'SUPERVISED' | 'OWN_GROUPS' | 'SELF';

export interface Grant {
  actions: readonly Action[];
  scope: Scope;
}

export interface SessionUser {
  id: string;
  academyId: string;
  role: AcademyRole;
  branchId: string | null;
  supervisesAll: boolean;
  /** StudentProfile.id when role = STUDENT */
  studentId?: string | null;
  nameAr: string;
  nameEn: string;
  locale: string;
  /** PlatformUser.id when this session is an audited support impersonation */
  impersonatorId?: string | null;
}

const FULL: readonly Action[] = ACTIONS;
const g = (scope: Scope, ...actions: Action[]): Grant => ({ actions, scope });
const full = (scope: Scope): Grant => ({ actions: FULL, scope });

export const MATRIX: Record<Role, Partial<Record<Module, Grant>>> = {
  ADMIN: {
    users: full('ALL'),
    branches: full('ALL'),
    programs: full('ALL'),
    registration: full('ALL'),
    groups: full('ALL'),
    schedule: full('ALL'),
    attendance: g('ALL', 'view', 'update', 'record', 'export'), // Edit (audited)
    content: full('ALL'),
    assessments: g('ALL', 'view', 'export'),
    finalProjects: g('ALL', 'view', 'export'),
    grades: g('ALL', 'view', 'update', 'export'), // Edit (audited)
    payments: full('ALL'),
    certificates: full('ALL'),
    communication: full('ALL'),
    reports: full('ALL'),
    kpis: g('ALL', 'view', 'export'),
    surveys: g('ALL', 'view', 'export'),
    settings: full('ALL'),
    audit: g('ALL', 'view', 'export'),
  },
  MANAGER: {
    users: g('ALL', 'view'),
    branches: full('ALL'),
    programs: full('ALL'),
    registration: full('ALL'),
    groups: full('ALL'),
    schedule: full('ALL'),
    attendance: g('ALL', 'view', 'export'),
    content: g('ALL', 'view'),
    assessments: g('ALL', 'view'),
    finalProjects: g('ALL', 'view'),
    grades: g('ALL', 'view', 'export'),
    payments: full('ALL'),
    certificates: g('ALL', 'view', 'approve', 'reject', 'export'),
    communication: g('ALL', 'view', 'create', 'message'), // announcements (all)
    reports: full('ALL'),
    kpis: g('ALL', 'view', 'export'),
    surveys: g('ALL', 'view', 'export'),
    audit: g('ALL', 'view', 'export'), // "View log"
  },
  HEAD_INSTRUCTOR: {
    branches: g('ALL', 'view'),
    programs: g('ALL', 'view', 'create', 'update'), // academic parts only (service-enforced)
    groups: g('ALL', 'view', 'assign'), // assign instructors (D4)
    schedule: g('ALL', 'view', 'assign'), // view all, edit instructor assignment
    attendance: g('SUPERVISED', 'view', 'export'),
    content: g('SUPERVISED', 'view', 'approve', 'reject'),
    assessments: g('SUPERVISED', 'view'), // review
    finalProjects: g('SUPERVISED', 'view', 'approve', 'reject'),
    grades: g('SUPERVISED', 'view', 'approve', 'reject', 'export'),
    certificates: g('SUPERVISED', 'view', 'nominate'),
    communication: g('SUPERVISED', 'view', 'create', 'message'), // to instructors
    reports: g('SUPERVISED', 'view', 'export'), // instructor & academic reports
    kpis: g('SUPERVISED', 'view', 'create', 'update', 'approve', 'export'), // define & review
    surveys: full('SUPERVISED'),
  },
  INSTRUCTOR: {
    programs: g('OWN_GROUPS', 'view'), // assigned courses
    groups: g('OWN_GROUPS', 'view'),
    schedule: g('OWN_GROUPS', 'view', 'update', 'create'), // meeting/recording links, makeup request
    attendance: g('OWN_GROUPS', 'view', 'record', 'export'),
    content: g('OWN_GROUPS', 'view', 'create', 'update', 'delete', 'submit'),
    assessments: g('OWN_GROUPS', 'view', 'create', 'update', 'delete', 'grade', 'submit'),
    finalProjects: g('OWN_GROUPS', 'view', 'grade', 'submit'),
    grades: g('OWN_GROUPS', 'view', 'create', 'update', 'submit', 'export'),
    communication: g('OWN_GROUPS', 'view', 'create', 'message'),
    reports: g('OWN_GROUPS', 'view', 'export'),
    kpis: g('SELF', 'view'),
    surveys: g('SELF', 'view'), // aggregated, anonymous
  },
  RECEPTIONIST: {
    users: g('BRANCH', 'view', 'create'), // students only, own branch (D13)
    branches: g('BRANCH', 'view'),
    programs: g('ALL', 'view'),
    registration: full('BRANCH'),
    groups: g('BRANCH', 'view', 'assign'), // place students
    schedule: g('BRANCH', 'view', 'book'),
    attendance: g('BRANCH', 'view', 'record'), // manual entry with reason (audited)
    payments: g('BRANCH', 'view', 'create', 'record', 'update', 'print', 'export'),
    certificates: g('BRANCH', 'view', 'print', 'update'), // print & hand over
    communication: g('BRANCH', 'view', 'create', 'message'),
    reports: g('BRANCH', 'view', 'export'),
  },
  STUDENT: {
    users: g('SELF', 'view', 'update'), // own profile
    programs: g('SELF', 'view'),
    registration: g('SELF', 'create', 'submit'),
    groups: g('SELF', 'view'),
    schedule: g('SELF', 'view'),
    attendance: g('SELF', 'view'),
    content: g('SELF', 'view'),
    assessments: g('SELF', 'view', 'submit'),
    finalProjects: g('SELF', 'view', 'submit'),
    grades: g('SELF', 'view'),
    payments: g('SELF', 'view'),
    certificates: g('SELF', 'view'),
    communication: g('SELF', 'view', 'message'),
    reports: g('SELF', 'view'),
    surveys: g('SELF', 'view', 'submit'),
  },
  // Platform owner: no academy data at all (docs/02 §7). Platform capabilities live in PLATFORM_CAPS.
  PLATFORM_ADMIN: {},
};

export const PLATFORM_CAPS = ['academies', 'plans', 'usage', 'invite', 'dlq', 'maintenance', 'impersonate'] as const;
export type PlatformCap = (typeof PLATFORM_CAPS)[number];
export function platformCan(role: Role, cap: PlatformCap): boolean {
  return role === 'PLATFORM_ADMIN' && PLATFORM_CAPS.includes(cap);
}

/** Modules that never reach a receptionist (segregation of duties, docs/02 §4 notes). */
export const ACADEMIC_MODULES: readonly Module[] = [
  'content',
  'assessments',
  'finalProjects',
  'grades',
  'kpis',
  'surveys',
] as const;

export function grantFor(role: Role, module: Module): Grant | undefined {
  return MATRIX[role][module];
}

export function hasModule(user: { role: Role }, module: Module): boolean {
  return grantFor(user.role, module) !== undefined;
}

export function can(user: { role: Role }, module: Module, action: Action): boolean {
  return grantFor(user.role, module)?.actions.includes(action) ?? false;
}

export function scopeOf(user: { role: Role }, module: Module): Scope | null {
  return grantFor(user.role, module)?.scope ?? null;
}

export class NotFoundError extends Error {
  readonly status = 404;
  constructor(message = 'not_found') {
    super(message);
    this.name = 'NotFoundError';
  }
}

export class ForbiddenError extends Error {
  readonly status = 403;
  constructor(message = 'forbidden') {
    super(message);
    this.name = 'ForbiddenError';
  }
}

/**
 * D3: no module access → 404 (don't leak that it exists); module visible but action denied → 403.
 */
export function assertCan(user: { role: Role }, module: Module, action: Action): void {
  if (!hasModule(user, module)) throw new NotFoundError();
  if (!can(user, module, action)) throw new ForbiddenError();
}

/** Segregation of duties: nobody approves what they made themselves. */
export function assertNotSelfApproval(user: Pick<SessionUser, 'id'>, makerId: string | null | undefined): void {
  if (makerId && makerId === user.id) throw new ForbiddenError('self_approval');
}
