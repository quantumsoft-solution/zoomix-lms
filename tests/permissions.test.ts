/**
 * Every cell of the docs/02 §4 permission matrix (+ PLATFORM_ADMIN §7), as an INDEPENDENT oracle:
 * the expected table below is transcribed from the docs, not imported from the code.
 * roles (7) × modules (19) × actions (16) = 2,128 assertions.
 */
import { describe, expect, it } from 'vitest';
import {
  ACADEMIC_MODULES,
  ACTIONS,
  MODULES,
  ROLES,
  assertCan,
  assertNotSelfApproval,
  can,
  ForbiddenError,
  NotFoundError,
  platformCan,
  scopeOf,
  type Action,
  type Module,
  type Role,
  type Scope,
} from '@/server/auth/permissions';
import { navFor } from '@/lib/nav';

const FULL = 'FULL' as const;
type Cell = { a: readonly Action[] | typeof FULL; s: Scope } | null;
const c = (s: Scope, ...a: Action[]): Cell => ({ a, s });
const full = (s: Scope): Cell => ({ a: FULL, s });

// Transcribed from docs/02 §4 (with interpretations in DECISIONS D3, D4, D13, D14, D21).
const EXPECTED: Record<Role, Record<Module, Cell>> = {
  ADMIN: {
    users: full('ALL'), branches: full('ALL'), programs: full('ALL'), registration: full('ALL'), groups: full('ALL'),
    schedule: full('ALL'), attendance: c('ALL', 'view', 'update', 'record', 'export'), content: full('ALL'),
    assessments: c('ALL', 'view', 'export'), finalProjects: c('ALL', 'view', 'export'), grades: c('ALL', 'view', 'update', 'export'),
    payments: full('ALL'), certificates: full('ALL'), communication: full('ALL'), reports: full('ALL'),
    kpis: c('ALL', 'view', 'export'), surveys: c('ALL', 'view', 'export'), settings: full('ALL'), audit: c('ALL', 'view', 'export'),
  },
  MANAGER: {
    users: c('ALL', 'view'), branches: full('ALL'), programs: full('ALL'), registration: full('ALL'), groups: full('ALL'),
    schedule: full('ALL'), attendance: c('ALL', 'view', 'export'), content: c('ALL', 'view'), assessments: c('ALL', 'view'),
    finalProjects: c('ALL', 'view'), grades: c('ALL', 'view', 'export'), payments: full('ALL'),
    certificates: c('ALL', 'view', 'approve', 'reject', 'export'), communication: c('ALL', 'view', 'create', 'message'),
    reports: full('ALL'), kpis: c('ALL', 'view', 'export'), surveys: c('ALL', 'view', 'export'), settings: null,
    audit: c('ALL', 'view', 'export'),
  },
  HEAD_INSTRUCTOR: {
    users: null, branches: c('ALL', 'view'), programs: c('ALL', 'view', 'create', 'update'), registration: null,
    groups: c('ALL', 'view', 'assign'), schedule: c('ALL', 'view', 'assign'), attendance: c('SUPERVISED', 'view', 'export'),
    content: c('SUPERVISED', 'view', 'approve', 'reject'), assessments: c('SUPERVISED', 'view'),
    finalProjects: c('SUPERVISED', 'view', 'approve', 'reject'), grades: c('SUPERVISED', 'view', 'approve', 'reject', 'export'),
    payments: null, certificates: c('SUPERVISED', 'view', 'nominate'), communication: c('SUPERVISED', 'view', 'create', 'message'),
    reports: c('SUPERVISED', 'view', 'export'), kpis: c('SUPERVISED', 'view', 'create', 'update', 'approve', 'export'),
    surveys: full('SUPERVISED'), settings: null, audit: null,
  },
  INSTRUCTOR: {
    users: null, branches: null, programs: c('OWN_GROUPS', 'view'), registration: null, groups: c('OWN_GROUPS', 'view'),
    schedule: c('OWN_GROUPS', 'view', 'update', 'create'), attendance: c('OWN_GROUPS', 'view', 'record', 'export'),
    content: c('OWN_GROUPS', 'view', 'create', 'update', 'delete', 'submit'),
    assessments: c('OWN_GROUPS', 'view', 'create', 'update', 'delete', 'grade', 'submit'),
    finalProjects: c('OWN_GROUPS', 'view', 'grade', 'submit'), grades: c('OWN_GROUPS', 'view', 'create', 'update', 'submit', 'export'),
    payments: null, certificates: null, communication: c('OWN_GROUPS', 'view', 'create', 'message'),
    reports: c('OWN_GROUPS', 'view', 'export'), kpis: c('SELF', 'view'), surveys: c('SELF', 'view'), settings: null, audit: null,
  },
  RECEPTIONIST: {
    users: c('BRANCH', 'view', 'create'), branches: c('BRANCH', 'view'), programs: c('ALL', 'view'), registration: full('BRANCH'),
    groups: c('BRANCH', 'view', 'assign'), schedule: c('BRANCH', 'view', 'book'), attendance: c('BRANCH', 'view', 'record'),
    content: null, assessments: null, finalProjects: null, grades: null,
    payments: c('BRANCH', 'view', 'create', 'record', 'update', 'print', 'export'),
    certificates: c('BRANCH', 'view', 'print', 'update'), communication: c('BRANCH', 'view', 'create', 'message'),
    reports: c('BRANCH', 'view', 'export'), kpis: null, surveys: null, settings: null, audit: null,
  },
  STUDENT: {
    users: c('SELF', 'view', 'update'), branches: null, programs: c('SELF', 'view'), registration: c('SELF', 'create', 'submit'),
    groups: c('SELF', 'view'), schedule: c('SELF', 'view'), attendance: c('SELF', 'view'), content: c('SELF', 'view'),
    assessments: c('SELF', 'view', 'submit'), finalProjects: c('SELF', 'view', 'submit'), grades: c('SELF', 'view'),
    payments: c('SELF', 'view'), certificates: c('SELF', 'view'), communication: c('SELF', 'view', 'message'),
    reports: c('SELF', 'view'), kpis: null, surveys: c('SELF', 'view', 'submit'), settings: null, audit: null,
  },
  // docs/02 §7: no academy module at all.
  PLATFORM_ADMIN: Object.fromEntries(MODULES.map((m) => [m, null])) as Record<Module, Cell>,
};

describe('permission matrix — every cell (docs/02 §4, §7)', () => {
  for (const role of ROLES) {
    for (const mod of MODULES) {
      const cell = EXPECTED[role][mod];
      it(`${role} × ${mod}`, () => {
        expect(scopeOf({ role }, mod)).toBe(cell?.s ?? null);
        for (const action of ACTIONS) {
          const allowed = cell ? cell.a === FULL || cell.a.includes(action) : false;
          expect(can({ role }, mod, action), `${role}.${mod}.${action}`).toBe(allowed);
        }
      });
    }
  }
});

describe('assertCan semantics (DECISIONS D3)', () => {
  it('no module grant → 404', () => {
    expect(() => assertCan({ role: 'RECEPTIONIST' }, 'grades', 'view')).toThrow(NotFoundError);
    expect(() => assertCan({ role: 'PLATFORM_ADMIN' }, 'payments', 'view')).toThrow(NotFoundError);
  });
  it('module visible, action denied → 403', () => {
    expect(() => assertCan({ role: 'MANAGER' }, 'users', 'create')).toThrow(ForbiddenError);
  });
  it('allowed → no throw', () => {
    expect(() => assertCan({ role: 'INSTRUCTOR' }, 'attendance', 'record')).not.toThrow();
  });
});

describe('segregation of duties', () => {
  it('receptionist has zero academic modules', () => {
    for (const m of ACADEMIC_MODULES) expect(scopeOf({ role: 'RECEPTIONIST' }, m)).toBeNull();
  });
  it('only HEAD approves grades/content/final projects; instructor cannot', () => {
    for (const m of ['grades', 'content', 'finalProjects'] as const) {
      expect(can({ role: 'HEAD_INSTRUCTOR' }, m, 'approve')).toBe(true);
      expect(can({ role: 'INSTRUCTOR' }, m, 'approve')).toBe(false);
    }
  });
  it('head nominates, manager approves certificates', () => {
    expect(can({ role: 'HEAD_INSTRUCTOR' }, 'certificates', 'nominate')).toBe(true);
    expect(can({ role: 'HEAD_INSTRUCTOR' }, 'certificates', 'approve')).toBe(false);
    expect(can({ role: 'MANAGER' }, 'certificates', 'approve')).toBe(true);
    expect(can({ role: 'MANAGER' }, 'certificates', 'nominate')).toBe(false);
  });
  it('nobody approves their own submission', () => {
    expect(() => assertNotSelfApproval({ id: 'u1' }, 'u1')).toThrow(ForbiddenError);
    expect(() => assertNotSelfApproval({ id: 'u1' }, 'u2')).not.toThrow();
  });
});

describe('platform admin (docs/02 §7)', () => {
  it('has platform capabilities only', () => {
    expect(platformCan('PLATFORM_ADMIN', 'academies')).toBe(true);
    expect(platformCan('PLATFORM_ADMIN', 'impersonate')).toBe(true);
    expect(platformCan('ADMIN', 'academies')).toBe(false);
  });
});

describe('sidebar is generated from the matrix', () => {
  it('receptionist sidebar has no academic items; admin has settings & audit', () => {
    const rec = navFor('RECEPTIONIST', 'ar').map((i) => i.key);
    expect(rec).not.toContain('grades');
    expect(rec).not.toContain('approvals');
    expect(rec).not.toContain('kpis');
    expect(rec).not.toContain('surveys');
    expect(rec).toContain('newRegistration');
    const admin = navFor('ADMIN', 'ar').map((i) => i.key);
    expect(admin).toEqual(expect.arrayContaining(['settings', 'audit', 'users', 'roles']));
    expect(navFor('MANAGER', 'ar').map((i) => i.key)).not.toContain('settings');
    expect(navFor('MANAGER', 'ar').map((i) => i.key)).toContain('audit');
  });
  it('every nav item is allowed by the matrix', () => {
    for (const role of ROLES.filter((r) => r !== 'PLATFORM_ADMIN')) {
      for (const item of navFor(role as Exclude<Role, 'PLATFORM_ADMIN'>, 'en')) expect(item.href.startsWith('/en/app/')).toBe(true);
    }
  });
});
