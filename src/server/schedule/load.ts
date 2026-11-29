/**
 * Loads the data the conflict engine needs. Conflict checks must see ALL of the academy's sessions (an
 * instructor may be busy in another branch), so this reads within the tenant — never across tenants — and
 * returns only ids/times, never names, to callers outside the user's scope.
 */
import type { Db } from '../db/prisma';
import type { Slot } from './conflicts';
import { getSettings } from '../settings';

export async function travelFn(db: Db, academyId: string) {
  const [rows, settings, branches] = await Promise.all([
    db.branchTravel.findMany({ where: { academyId }, take: 1000 }),
    getSettings(db),
    db.branch.findMany({ where: { academyId }, select: { id: true, isOnline: true }, take: 500 }),
  ]);
  const map = new Map(rows.map((r) => [`${r.fromBranchId}>${r.toBranchId}`, r.minutes]));
  const online = new Set(branches.filter((b) => b.isOnline).map((b) => b.id));
  const def = settings['schedule.travelBufferMinutes'];
  return (a: string, b: string) => (a === b || online.has(a) || online.has(b) ? 0 : (map.get(`${a}>${b}`) ?? def));
}

export async function loadExistingSlots(db: Db, academyId: string, f: { instructorIds: string[]; roomIds: string[]; groupIds?: string[]; from: Date; to: Date; excludeGroupId?: string }): Promise<Slot[]> {
  const pad = 12 * 3600_000; // include neighbours for travel checks
  const range = { startAt: { lt: new Date(f.to.getTime() + pad) }, endAt: { gt: new Date(f.from.getTime() - pad) } };
  const or = [
    ...(f.instructorIds.length ? [{ instructorId: { in: f.instructorIds } }] : []),
    ...(f.roomIds.length ? [{ roomId: { in: f.roomIds } }] : []),
    ...(f.groupIds?.length ? [{ groupId: { in: f.groupIds } }] : []),
  ];
  if (!or.length) return [];
  const [sessions, bookings] = await Promise.all([
    db.session.findMany({
      where: { academyId, ...range, status: { in: ['SCHEDULED', 'MAKEUP', 'HELD'] }, OR: or, ...(f.excludeGroupId ? { groupId: { not: f.excludeGroupId } } : {}) },
      select: { id: true, groupId: true, startAt: true, endAt: true, instructorId: true, roomId: true, group: { select: { branchId: true, deliveryMode: true } } },
      take: 5000,
    }),
    f.roomIds.length
      ? db.roomBooking.findMany({ where: { academyId, roomId: { in: f.roomIds }, sessionId: null, ...range }, select: { id: true, roomId: true, startAt: true, endAt: true }, take: 2000 })
      : [],
  ]);
  return [
    ...sessions.map((s) => ({ id: s.id, groupId: s.groupId, startAt: s.startAt, endAt: s.endAt, instructorId: s.instructorId, roomId: s.roomId, branchId: s.group.branchId, mode: s.group.deliveryMode })),
    ...bookings.map((b) => ({ id: b.id, startAt: b.startAt, endAt: b.endAt, roomId: b.roomId, mode: 'IN_PERSON' as const })),
  ];
}
