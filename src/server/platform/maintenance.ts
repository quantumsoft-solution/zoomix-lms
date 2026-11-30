/**
 * Maintenance windows (docs/14 §8): platform-wide (academyId null) or per academy. Users see a banner from 48 h
 * before; while a read-only window is active every mutation (Server Action / mutating route) is rejected with
 * `maintenance`. The public status page lists current and upcoming windows. Platform table (no RLS).
 */
import { rootPrisma } from '../db/prisma';
import { DomainError } from '../core/errors';
import type { PlatformActor } from './academies';

export const BANNER_LEAD_MS = 48 * 3600_000;
let cache: { at: number; rows: Awaited<ReturnType<typeof load>> } | null = null;

async function load(now: Date) {
  return rootPrisma.maintenanceWindow.findMany({ where: { endsAt: { gt: now }, startsAt: { lt: new Date(now.getTime() + BANNER_LEAD_MS) } }, orderBy: { startsAt: 'asc' }, take: 50 });
}

/** Windows relevant now (active or starting within 48 h). Cached 30 s per process — it's read on every action. */
export async function relevantWindows(academyId: string | null, now = new Date()) {
  if (!cache || now.getTime() - cache.at > 30_000) cache = { at: now.getTime(), rows: await load(now) };
  return cache.rows.filter((w) => (w.academyId === null || w.academyId === academyId) && w.endsAt > now);
}

export async function activeReadOnly(academyId: string, now = new Date()) {
  return (await relevantWindows(academyId, now)).find((w) => w.readOnly && w.startsAt <= now) ?? null;
}

/** Throws `maintenance` (503) when writes are frozen for this academy. */
export async function assertWritable(academyId: string) {
  const w = await activeReadOnly(academyId);
  if (w) throw new DomainError('maintenance', { until: w.endsAt.toISOString() }, 503);
}

export function invalidateMaintenanceCache() {
  cache = null;
}

export async function scheduleWindow(actor: PlatformActor, input: { academyId: string | null; startsAt: Date; endsAt: Date; messageAr: string; messageEn: string; readOnly: boolean }, meta: { ip?: string | null; requestId?: string | null } = {}) {
  if (input.endsAt <= input.startsAt || input.endsAt.getTime() - input.startsAt.getTime() > 24 * 3600_000) throw new DomainError('validation');
  if (input.endsAt <= new Date()) throw new DomainError('validation');
  const w = await rootPrisma.maintenanceWindow.create({ data: input });
  await rootPrisma.platformAuditLog.create({ data: { actorId: actor.id, action: 'maintenance.schedule', academyId: input.academyId, entityType: 'MaintenanceWindow', entityId: w.id, after: { startsAt: input.startsAt, endsAt: input.endsAt, readOnly: input.readOnly } as never, ip: meta.ip ?? null, requestId: meta.requestId ?? null } });
  invalidateMaintenanceCache();
  return w;
}

export async function cancelWindow(actor: PlatformActor, id: string, meta: { ip?: string | null; requestId?: string | null } = {}) {
  const w = await rootPrisma.maintenanceWindow.findUnique({ where: { id } });
  if (!w) throw new DomainError('notFound', {}, 404);
  await rootPrisma.maintenanceWindow.delete({ where: { id } });
  await rootPrisma.platformAuditLog.create({ data: { actorId: actor.id, action: 'maintenance.cancel', academyId: w.academyId, entityType: 'MaintenanceWindow', entityId: id, ip: meta.ip ?? null, requestId: meta.requestId ?? null } });
  invalidateMaintenanceCache();
}

export async function upcomingWindows() {
  return rootPrisma.maintenanceWindow.findMany({ where: { endsAt: { gt: new Date() } }, orderBy: { startsAt: 'asc' }, take: 50 });
}
