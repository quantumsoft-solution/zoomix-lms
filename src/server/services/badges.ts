import { scopeWhere } from '../auth/scope';
import { can } from '../auth/permissions';
import type { UserCtx } from '../ctx';

/** Sidebar count badges (lime pill). Cheap counts only, scope + tenant filtered. */
export async function navBadges(ctx: UserCtx): Promise<Record<string, number>> {
  const { user, db } = ctx;
  const out: Record<string, number> = {};
  if (can(user, 'certificates', 'approve')) {
    out.certificates = await db.certificate.count({ where: { AND: [scopeWhere(user, 'certificates', 'certificate'), { status: 'NOMINATED' }] } });
  }
  if (can(user, 'content', 'approve')) {
    const [c, g] = await Promise.all([
      db.contentItem.count({ where: { AND: [scopeWhere(user, 'content', 'content'), { status: 'PENDING' }] } }),
      db.gradeBatch.count({ where: { AND: [scopeWhere(user, 'grades', 'gradeBatch'), { status: 'SUBMITTED' }] } }),
    ]);
    out.approvals = c + g;
  }
  if (can(user, 'registration', 'update')) {
    out.requests = await db.registrationRequest.count({ where: { AND: [scopeWhere(user, 'registration', 'registrationRequest'), { status: 'NEW' }] } });
  }
  for (const k of Object.keys(out)) if (!out[k]) delete out[k];
  return out;
}
