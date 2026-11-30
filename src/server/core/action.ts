import 'server-only';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { getSession, requestMeta } from '../auth/session';
import { requireTenant } from '../tenancy/context';
import { assertCan, ForbiddenError, NotFoundError, type Action, type Module } from '../auth/permissions';
import { hasFreshStepUp } from '../services/auth';
import { makeCtx, type UserCtx } from '../ctx';
import { ConflictError, DomainError, StepUpRequiredError } from './errors';
import { log } from '../observability/logger';
import { afterActionDrain } from '../jobs/drain';
import { hasNul } from './input';
import { securitySignal } from '../security/alerts';
import { reportError, scrubText } from '../observability/errors';
import { assertWritable } from '../platform/maintenance';

export type ActionResult<R> =
  | { ok: true; data: R }
  | { ok: false; error: string; params?: Record<string, string | number>; fieldErrors?: Record<string, string[]>; current?: unknown };

export interface ActionOptions<S extends z.ZodTypeAny> {
  module: Module;
  action: Action;
  input: S;
  /** Require a fresh step-up (docs/12 §2.6) */
  stepUp?: boolean;
}

/**
 * The ONLY way to define a mutating Server Action (docs/12 AC-1):
 * tenant → session (2FA complete) → assertCan → zod → step-up → handler → error mapping.
 */
export function defineAction<S extends z.ZodTypeAny, R>(
  opts: ActionOptions<S>,
  handler: (ctx: UserCtx, input: z.infer<S>) => Promise<R>,
): (raw: z.input<S>) => Promise<ActionResult<R>> {
  return async (raw) => {
    const meta = await requestMeta();
    let who: { academyId: string; userId: string } | null = null;
    // > 50 denials / 5 min for one user → security alert (docs/12 §6)
    const deniedSignal = async () => (who ? securitySignal('permissionDenials', who.academyId, who.userId, { module: opts.module }) : 0);
    try {
      const tenant = await requireTenant();
      if (tenant.status === 'SUSPENDED' || tenant.status === 'PENDING_DELETION') throw new ForbiddenError('tenant_readonly');
      const s = await getSession();
      if (!s || s.twoFactorPending) return { ok: false, error: 'unauthenticated' };
      who = { academyId: tenant.id, userId: s.user.id };
      await assertWritable(tenant.id); // read-only maintenance window (docs/14 §8)
      assertCan(s.user, opts.module, opts.action);
      if (hasNul(raw)) return { ok: false, error: 'validation' }; // NUL bytes never reach the DB (ZAP Phase 6)
      const parsed = opts.input.safeParse(raw);
      if (!parsed.success) {
        const fieldErrors: Record<string, string[]> = {};
        for (const i of parsed.error.issues) (fieldErrors[i.path.join('.') || '_'] ??= []).push(i.message);
        return { ok: false, error: 'validation', fieldErrors };
      }
      if (opts.stepUp && !hasFreshStepUp(s.stepUpAt)) throw new StepUpRequiredError();
      const ctx = makeCtx(tenant.id, s.user, meta);
      const data = await handler(ctx, parsed.data);
      await afterActionDrain(tenant.id); // serverless: deliver outbox / run queued jobs after the response
      return { ok: true, data };
    } catch (e) {
      if (e instanceof ConflictError) return { ok: false, error: 'conflict', current: e.current };
      if (e instanceof DomainError) return { ok: false, error: e.code, params: e.params };
      if (e instanceof NotFoundError) {
        log.security('authz.not_found', { module: opts.module, action: opts.action, requestId: meta.requestId });
        await deniedSignal();
        return { ok: false, error: 'notFound' };
      }
      if (e instanceof ForbiddenError) {
        log.security('authz.denied', { module: opts.module, action: opts.action, reason: e.message, requestId: meta.requestId });
        await deniedSignal();
        return { ok: false, error: e.message === 'self_approval' ? 'selfApproval' : 'forbidden' };
      }
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return { ok: false, error: 'duplicate', params: { field: String((e.meta?.target as string[] | undefined)?.at(-1) ?? '') } };
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') return { ok: false, error: 'notFound' };
      log.error('action.failed', { module: opts.module, action: opts.action, requestId: meta.requestId, err: e instanceof Error ? scrubText(e.message) : 'error' });
      reportError(e, { where: `action:${opts.module}.${opts.action}`, requestId: meta.requestId, academyId: who?.academyId, userId: who?.userId });
      return { ok: false, error: 'server', params: { ref: meta.requestId ?? '' } };
    }
  };
}
