/**
 * Navigation generated from the permission matrix (single source of truth, docs/02 §6).
 * An item shows only if the role has a grant for its module (and, when given, the required action).
 */
import { can, hasModule, type Action, type Module, type AcademyRole as Role } from '@/server/auth/permissions';

export const ROLE_BASE: Record<Role, string> = {
  ADMIN: 'admin',
  MANAGER: 'manager',
  HEAD_INSTRUCTOR: 'head',
  INSTRUCTOR: 'instructor',
  RECEPTIONIST: 'reception',
  STUDENT: 'student',
};

export type NavSection = 'main' | 'operations' | 'academic' | 'monitoring' | 'system';

export type IconName =
  | 'home'
  | 'users'
  | 'shield'
  | 'building'
  | 'layers'
  | 'group'
  | 'calendar'
  | 'wallet'
  | 'award'
  | 'chart'
  | 'gauge'
  | 'settings'
  | 'history'
  | 'inbox'
  | 'userPlus'
  | 'check'
  | 'book'
  | 'clipboard'
  | 'message'
  | 'megaphone'
  | 'star'
  | 'door'
  | 'graduation'
  | 'flag';

export interface NavDef {
  key: string;
  section: NavSection;
  icon: IconName;
  module: Module | null; // null = always (dashboard)
  action?: Action;
  /** path segment under /app/<roleBase>/ per role; omit role = not shown for that role */
  paths: Partial<Record<Role, string>>;
}

const ALL_ROLES = (seg: string): Record<Role, string> => ({
  ADMIN: seg,
  MANAGER: seg,
  HEAD_INSTRUCTOR: seg,
  INSTRUCTOR: seg,
  RECEPTIONIST: seg,
  STUDENT: seg,
});

export const NAV_DEFS: NavDef[] = [
  { key: 'dashboard', section: 'main', icon: 'home', module: null, paths: ALL_ROLES('') },
  // Operations
  { key: 'newRegistration', section: 'operations', icon: 'userPlus', module: 'registration', action: 'create', paths: { RECEPTIONIST: 'register' } },
  { key: 'requests', section: 'operations', icon: 'inbox', module: 'registration', action: 'update', paths: { ADMIN: 'requests', MANAGER: 'requests', RECEPTIONIST: 'requests' } },
  { key: 'students', section: 'operations', icon: 'graduation', module: 'users', paths: { MANAGER: 'students', RECEPTIONIST: 'students' } },
  { key: 'approvals', section: 'academic', icon: 'check', module: 'content', action: 'approve', paths: { HEAD_INSTRUCTOR: 'approvals' } },
  { key: 'instructors', section: 'academic', icon: 'users', module: 'kpis', action: 'update', paths: { HEAD_INSTRUCTOR: 'instructors' } },
  { key: 'programs', section: 'operations', icon: 'layers', module: 'programs', action: 'update', paths: { ADMIN: 'programs', MANAGER: 'programs', HEAD_INSTRUCTOR: 'programs' } },
  { key: 'groups', section: 'operations', icon: 'group', module: 'groups', paths: { ADMIN: 'groups', MANAGER: 'groups', HEAD_INSTRUCTOR: 'groups', INSTRUCTOR: 'groups', RECEPTIONIST: 'groups' } },
  { key: 'schedule', section: 'operations', icon: 'calendar', module: 'schedule', paths: ALL_ROLES('schedule') },
  { key: 'rooms', section: 'operations', icon: 'door', module: 'schedule', action: 'book', paths: { ADMIN: 'rooms', MANAGER: 'rooms', RECEPTIONIST: 'rooms' } },
  { key: 'courses', section: 'main', icon: 'book', module: 'content', paths: { STUDENT: 'courses' } },
  { key: 'assignments', section: 'main', icon: 'clipboard', module: 'assessments', action: 'submit', paths: { STUDENT: 'assignments' } },
  { key: 'grades', section: 'main', icon: 'star', module: 'grades', paths: { STUDENT: 'grades' } },
  { key: 'finalProject', section: 'main', icon: 'flag', module: 'finalProjects', action: 'submit', paths: { STUDENT: 'final-project' } },
  { key: 'payments', section: 'operations', icon: 'wallet', module: 'payments', paths: { ADMIN: 'payments', MANAGER: 'payments', RECEPTIONIST: 'payments', STUDENT: 'dues' } },
  { key: 'certificates', section: 'operations', icon: 'award', module: 'certificates', paths: { ADMIN: 'certificates', MANAGER: 'certificates', HEAD_INSTRUCTOR: 'certificates', RECEPTIONIST: 'certificates', STUDENT: 'certificate' } },
  { key: 'messages', section: 'operations', icon: 'message', module: 'communication', action: 'message', paths: { INSTRUCTOR: 'messages', RECEPTIONIST: 'messages', STUDENT: 'messages', HEAD_INSTRUCTOR: 'messages' } },
  { key: 'announcements', section: 'operations', icon: 'megaphone', module: 'communication', action: 'create', paths: { ADMIN: 'announcements', MANAGER: 'announcements' } },
  // Monitoring
  { key: 'reports', section: 'monitoring', icon: 'chart', module: 'reports', paths: { ADMIN: 'reports', MANAGER: 'reports', HEAD_INSTRUCTOR: 'reports', INSTRUCTOR: 'reports', RECEPTIONIST: 'reports' } },
  { key: 'kpis', section: 'monitoring', icon: 'gauge', module: 'kpis', paths: { ADMIN: 'kpis', MANAGER: 'kpis', HEAD_INSTRUCTOR: 'kpis', INSTRUCTOR: 'kpis' } },
  { key: 'surveys', section: 'monitoring', icon: 'star', module: 'surveys', paths: { ADMIN: 'surveys', MANAGER: 'surveys', HEAD_INSTRUCTOR: 'surveys', STUDENT: 'surveys' } },
  // System
  { key: 'users', section: 'system', icon: 'users', module: 'users', action: 'update', paths: { ADMIN: 'users' } },
  { key: 'roles', section: 'system', icon: 'shield', module: 'users', action: 'update', paths: { ADMIN: 'roles' } },
  { key: 'branches', section: 'system', icon: 'building', module: 'branches', action: 'update', paths: { ADMIN: 'branches', MANAGER: 'branches' } },
  { key: 'migration', section: 'system', icon: 'layers', module: 'groups', action: 'create', paths: { ADMIN: 'migration' } },
  { key: 'settings', section: 'system', icon: 'settings', module: 'settings', action: 'update', paths: { ADMIN: 'settings' } },
  { key: 'audit', section: 'system', icon: 'history', module: 'audit', paths: { ADMIN: 'audit', MANAGER: 'audit' } },
];

export interface NavItem {
  key: string;
  href: string;
  icon: IconName;
  section: NavSection;
}

export function navFor(role: Role, locale: string): NavItem[] {
  const base = `/${locale}/app/${ROLE_BASE[role]}`;
  return NAV_DEFS.filter((d) => {
    const seg = d.paths[role];
    if (seg === undefined) return false;
    if (d.module === null) return true;
    if (!hasModule({ role }, d.module)) return false;
    return d.action ? can({ role }, d.module, d.action) : true;
  }).map((d) => ({
    key: d.key,
    href: d.paths[role] ? `${base}/${d.paths[role]}` : base,
    icon: d.icon,
    section: d.section,
  }));
}

/** Bottom tab bar (mobile) for Student & Instructor (docs/06). */
export function bottomTabsFor(role: Role, locale: string): NavItem[] | null {
  const base = `/${locale}/app/${ROLE_BASE[role]}`;
  if (role === 'STUDENT')
    return [
      { key: 'home', href: base, icon: 'home', section: 'main' },
      { key: 'schedule', href: `${base}/schedule`, icon: 'calendar', section: 'main' },
      { key: 'courses', href: `${base}/courses`, icon: 'book', section: 'main' },
      { key: 'dues', href: `${base}/dues`, icon: 'wallet', section: 'main' },
      { key: 'more', href: `${base}/more`, icon: 'layers', section: 'main' },
    ];
  if (role === 'INSTRUCTOR')
    return [
      { key: 'today', href: base, icon: 'home', section: 'main' },
      { key: 'schedule', href: `${base}/schedule`, icon: 'calendar', section: 'main' },
      { key: 'myGroups', href: `${base}/groups`, icon: 'group', section: 'main' },
      { key: 'myKpis', href: `${base}/kpis`, icon: 'gauge', section: 'main' },
      { key: 'more', href: `${base}/more`, icon: 'layers', section: 'main' },
    ];
  return null;
}

/** Resolve the module that guards a given /app/<role>/<seg> path (used by the catch-all page). */
export function moduleForPath(role: Role, seg: string): NavDef | undefined {
  return NAV_DEFS.find((d) => d.paths[role] === seg);
}
