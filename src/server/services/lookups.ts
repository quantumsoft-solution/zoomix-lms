/** Small option lists for forms — always scoped. */
import type { UserCtx } from '../ctx';
import { scopeWhere } from '../auth/scope';
import { hasModule } from '../auth/permissions';

export async function branchOptions(ctx: UserCtx, locale: string) {
  if (!hasModule(ctx.user, 'branches')) return [];
  const rows = await ctx.db.branch.findMany({ where: { AND: [scopeWhere(ctx.user, 'branches', 'branch'), { isActive: true }] }, orderBy: { code: 'asc' }, take: 200 });
  return rows.map((b) => ({ id: b.id, code: b.code, name: locale === 'ar' ? b.nameAr : b.nameEn, isOnline: b.isOnline }));
}

export async function branchNameMap(ctx: UserCtx, locale: string) {
  return new Map((await branchOptions(ctx, locale)).map((b) => [b.id, b.name]));
}

export async function headOptions(ctx: UserCtx, locale: string) {
  const rows = await ctx.db.user.findMany({
    where: { academyId: ctx.academyId, role: 'HEAD_INSTRUCTOR', isActive: true, deletedAt: null },
    include: { staffProfile: true },
    take: 100,
  });
  return rows.map((u) => ({ id: u.id, name: (locale === 'ar' ? u.staffProfile?.nameAr : u.staffProfile?.nameEn) ?? u.email ?? u.id }));
}
