import { makeCtx, type UserCtx } from '@/server/ctx';
import { sessionUserOf } from './factory';

export async function ctxFor(academyId: string, userId: string): Promise<UserCtx> {
  return makeCtx(academyId, await sessionUserOf(academyId, userId), { requestId: 'test' });
}

/** Assert a promise rejects with a NotFound/Domain/Forbidden error name. */
export async function rejectsWith(p: Promise<unknown>, name: 'NotFoundError' | 'ForbiddenError' | 'DomainError' | 'ConflictError', code?: string) {
  try {
    await p;
  } catch (e) {
    const err = e as Error & { code?: string };
    if (err.name !== name) throw new Error(`expected ${name}, got ${err.name}: ${err.message}`);
    if (code && err.code !== code) throw new Error(`expected code ${code}, got ${err.code}`);
    return;
  }
  throw new Error(`expected ${name} but resolved`);
}
