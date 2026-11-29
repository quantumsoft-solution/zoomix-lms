import 'server-only';
import { cookies } from 'next/headers';
import { scopeOf, type Module, type SessionUser } from './auth/permissions';

export const BRANCH_FILTER_COOKIE = 'branch_filter';

/**
 * Topbar branch switcher value for ALL-scope roles. Returns null for "All branches".
 * Non-ALL-scope users never get a filter here — their scope already restricts them.
 */
export async function getBranchFilter(user: Pick<SessionUser, 'role'>, module: Module = 'branches'): Promise<string | null> {
  if (scopeOf(user, module) !== 'ALL') return null;
  const v = (await cookies()).get(BRANCH_FILTER_COOKIE)?.value;
  return v && v !== 'ALL' ? v : null;
}
