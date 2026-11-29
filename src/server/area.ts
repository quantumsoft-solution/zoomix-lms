import 'server-only';
import { notFound } from 'next/navigation';
import { requireUserCtx } from './auth/session';
import { ROLE_BASE, moduleForPath } from '@/lib/nav';
import { can, hasModule, type Module, type AcademyRole as Role } from './auth/permissions';

/** Each /app/<area> belongs to exactly one role. Other roles get 404. */
export async function guardArea(locale: string, area: string) {
  const r = await requireUserCtx(locale);
  if (ROLE_BASE[r.user.role] !== area) notFound();
  return r;
}

/** Page-level module guard: no grant → 404 (D3). */
export async function guardPage(locale: string, area: string, module: Module, action: Parameters<typeof can>[2] = 'view') {
  const r = await guardArea(locale, area);
  if (!hasModule(r.user, module) || !can(r.user, module, action)) notFound();
  return r;
}

/** Phase in which each nav screen lands (docs/10). */
const PHASE: Record<string, number> = {
  newRegistration: 2, requests: 2, students: 2, rooms: 2, schedule: 2, payments: 2, messages: 3,
  approvals: 3, courses: 3, assignments: 3, grades: 3, finalProject: 3, instructors: 4,
  certificates: 4, announcements: 4, reports: 4, kpis: 4, surveys: 4,
};

/** Resolve a not-yet-built nav path: returns its key + phase if the role may see it, else 404. */
export function resolveComingSoon(role: Role, seg: string): { key: string; phase: number } {
  const def = moduleForPath(role, seg);
  if (!def) notFound();
  if (def.module && (!hasModule({ role }, def.module) || (def.action && !can({ role }, def.module, def.action)))) notFound();
  return { key: def.key, phase: PHASE[def.key] ?? 2 };
}
