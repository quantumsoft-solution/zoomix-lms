import 'server-only';
import { headers } from 'next/headers';
import { getSession, requestMeta } from '../auth/session';
import { requireTenant } from '../tenancy/context';
import { assertCan, ForbiddenError, NotFoundError, type Action, type Module } from '../auth/permissions';
import { makeCtx, type UserCtx } from '../ctx';
import { hasFreshStepUp } from '../services/auth';
import { DomainError } from './errors';
import { log } from '../observability/logger';

/**
 * Guarded route handler (docs/12 AC-1): tenant → session → assertCan → (step-up) → handler.
 * Mutating methods also verify Origin == Host (CSRF, docs/12 §5).
 */
export function guardedRoute(
  opts: { module: Module; action: Action; stepUp?: boolean },
  handler: (ctx: UserCtx, req: Request, params: Record<string, string>) => Promise<Response>,
) {
  return async (req: Request, routeCtx: { params: Promise<Record<string, string>> }) => {
    const meta = await requestMeta();
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        const h = await headers();
        const origin = h.get('origin');
        const allowed = new Set([h.get('host'), h.get('x-forwarded-host'), ...(process.env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean)]);
        if (!origin || !allowed.has(new URL(origin).host)) return new Response('Forbidden', { status: 403 });
      }
      const tenant = await requireTenant();
      const s = await getSession();
      if (!s || s.twoFactorPending) return new Response('Unauthorized', { status: 401 });
      assertCan(s.user, opts.module, opts.action);
      if (opts.stepUp && !hasFreshStepUp(s.stepUpAt)) return Response.json({ error: 'stepUpRequired' }, { status: 401 });
      return await handler(makeCtx(tenant.id, s.user, meta), req, await routeCtx.params);
    } catch (e) {
      if (e instanceof NotFoundError) return new Response('Not found', { status: 404 });
      if (e instanceof ForbiddenError) return new Response('Forbidden', { status: 403 });
      if (e instanceof DomainError) return Response.json({ error: e.code, params: e.params }, { status: e.status });
      log.error('route.failed', { requestId: meta.requestId, err: e instanceof Error ? e.message : String(e) });
      return Response.json({ error: 'server', ref: meta.requestId }, { status: 500 });
    }
  };
}

export function fileResponse(buf: Buffer, filename: string, type: string) {
  return new Response(new Uint8Array(buf), {
    headers: {
      'Content-Type': type,
      'Content-Disposition': `attachment; filename="${filename.replace(/[^\w.-]/g, '_')}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
