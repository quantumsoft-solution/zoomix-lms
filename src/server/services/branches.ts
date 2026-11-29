/**
 * M2 Branches & rooms. OWNS: Branch, Room, BranchTravel.
 */
import type { z } from 'zod';
import type { UserCtx } from '../ctx';
import { assertCan, NotFoundError } from '../auth/permissions';
import { scopeWhere } from '../auth/scope';
import { audit, diff } from '../audit/audit';
import { DomainError } from '../core/errors';
import { assertBranchCapacity } from '../tenancy/limits';
import type { branchSchema, roomSchema, travelSchema } from '@/lib/validators/branches';

export const OWNS = ['branch', 'room', 'branchTravel'] as const;

export async function listBranchesWithRooms(ctx: UserCtx) {
  assertCan(ctx.user, 'branches', 'view');
  return ctx.db.branch.findMany({
    where: scopeWhere(ctx.user, 'branches', 'branch'),
    include: { rooms: { where: { deletedAt: null }, orderBy: { name: 'asc' }, take: 200 }, travelFrom: true },
    orderBy: [{ isActive: 'desc' }, { code: 'asc' }],
    take: 200,
  });
}

export async function saveBranch(ctx: UserCtx, input: z.infer<typeof branchSchema>) {
  assertCan(ctx.user, 'branches', input.id ? 'update' : 'create');
  return ctx.tx(async (tx) => {
    const data = { code: input.code, nameAr: input.nameAr, nameEn: input.nameEn, address: input.address ?? null, phone: input.phone ?? null, mapUrl: input.mapUrl ?? null, isOnline: input.isOnline, isActive: input.isActive };
    if (!input.id) {
      await assertBranchCapacity(tx, ctx.academyId);
      const b = await tx.branch.create({ data });
      await audit(tx, { actor: ctx.user, module: 'branches', action: 'branch.create', entityType: 'Branch', entityId: b.id, after: data, meta: ctx.meta });
      return { id: b.id };
    }
    const cur = await tx.branch.findFirst({ where: { AND: [scopeWhere(ctx.user, 'branches', 'branch'), { id: input.id }] } });
    if (!cur) throw new NotFoundError();
    if (!cur.isActive && input.isActive) await assertBranchCapacity(tx, ctx.academyId);
    await tx.branch.update({ where: { id: cur.id }, data });
    const d = diff(cur as unknown as Record<string, unknown>, data);
    if (d.changed) await audit(tx, { actor: ctx.user, module: 'branches', action: 'branch.update', entityType: 'Branch', entityId: cur.id, before: d.before, after: d.after, meta: ctx.meta });
    return { id: cur.id };
  });
}

/** Future usage of a room: scheduled sessions or bookings ending after now. */
async function futureUseCount(ctx: UserCtx, roomId: string) {
  const now = new Date();
  const [s, b] = await Promise.all([
    ctx.db.session.count({ where: { academyId: ctx.academyId, roomId, endAt: { gt: now }, status: { in: ['SCHEDULED', 'MAKEUP'] } } }),
    ctx.db.roomBooking.count({ where: { academyId: ctx.academyId, roomId, endAt: { gt: now } } }),
  ]);
  return s + b;
}

export async function saveRoom(ctx: UserCtx, input: z.infer<typeof roomSchema>) {
  assertCan(ctx.user, 'branches', input.id ? 'update' : 'create');
  if (input.capacity <= 0) throw new DomainError('capacityPositive');
  const branch = await ctx.db.branch.findFirst({ where: { AND: [scopeWhere(ctx.user, 'branches', 'branch'), { id: input.branchId }] } });
  if (!branch) throw new NotFoundError();
  const data = { branchId: input.branchId, name: input.name, nameEn: input.nameEn ?? null, capacity: input.capacity, type: input.type, equipment: input.equipment, isActive: input.isActive };
  if (!input.id) {
    return ctx.tx(async (tx) => {
      const r = await tx.room.create({ data });
      await audit(tx, { actor: ctx.user, module: 'branches', action: 'room.create', entityType: 'Room', entityId: r.id, after: data, meta: ctx.meta });
      return { id: r.id };
    });
  }
  const cur = await ctx.db.room.findFirst({ where: { AND: [scopeWhere(ctx.user, 'branches', 'room'), { id: input.id, deletedAt: null }] } });
  if (!cur) throw new NotFoundError();
  // M2: deactivating (or moving) a room with future bookings requires reassignment first
  if ((cur.isActive && !input.isActive) || cur.branchId !== input.branchId) {
    if ((await futureUseCount(ctx, cur.id)) > 0) throw new DomainError('roomHasFutureBookings', {}, 409);
  }
  return ctx.tx(async (tx) => {
    await tx.room.update({ where: { id: cur.id }, data });
    const d = diff(cur as unknown as Record<string, unknown>, data);
    if (d.changed) await audit(tx, { actor: ctx.user, module: 'branches', action: 'room.update', entityType: 'Room', entityId: cur.id, before: d.before, after: d.after, meta: ctx.meta });
    return { id: cur.id };
  });
}

export async function setTravel(ctx: UserCtx, input: z.infer<typeof travelSchema>) {
  assertCan(ctx.user, 'branches', 'update');
  const ids = [input.fromBranchId, input.toBranchId];
  const n = await ctx.db.branch.count({ where: { AND: [scopeWhere(ctx.user, 'branches', 'branch'), { id: { in: ids } }] } });
  if (n !== 2 || input.fromBranchId === input.toBranchId) throw new NotFoundError();
  return ctx.tx(async (tx) => {
    for (const [from, to] of [[input.fromBranchId, input.toBranchId], [input.toBranchId, input.fromBranchId]]) {
      await tx.branchTravel.upsert({
        where: { fromBranchId_toBranchId: { fromBranchId: from, toBranchId: to } },
        update: { minutes: input.minutes },
        create: { fromBranchId: from, toBranchId: to, minutes: input.minutes },
      });
    }
    await audit(tx, { actor: ctx.user, module: 'branches', action: 'travel.set', entityType: 'BranchTravel', entityId: ids.join(':'), after: input, meta: ctx.meta });
  });
}
