import { guardedRoute } from '@/server/core/route';
import { validateAndStore } from '@/server/storage/upload';
import { DomainError } from '@/server/core/errors';
import { limit } from '@/server/security/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * Upload endpoint. Purpose decides who may upload: content (instructor/admin), submissions (student).
 * Origin-checked (guardedRoute), rate-limited per user, validated (docs/12 §3). Returns the stored key.
 */
async function handle(purpose: 'content' | 'submissions', ctx: Parameters<Parameters<typeof guardedRoute>[1]>[0], req: Request) {
  if ((await limit(ctx.academyId, 'upload', ctx.user.id)).limited) throw new DomainError('rateLimited', {}, 429);
  const fd = await req.formData();
  const file = fd.get('file');
  if (!(file instanceof File)) throw new DomainError('invalidFile');
  const stored = await validateAndStore(ctx.academyId, purpose, { name: file.name, type: file.type, bytes: Buffer.from(await file.arrayBuffer()) });
  return Response.json(stored);
}

const content = guardedRoute({ module: 'content', action: 'create' }, (ctx, req) => handle('content', ctx, req));
const submissions = guardedRoute({ module: 'assessments', action: 'submit' }, (ctx, req) => handle('submissions', ctx, req));

export async function POST(req: Request, routeCtx: { params: Promise<Record<string, string>> }) {
  const purpose = new URL(req.url).searchParams.get('purpose');
  if (purpose === 'content') return content(req, routeCtx);
  if (purpose === 'submissions') return submissions(req, routeCtx);
  return new Response('Bad request', { status: 400 });
}
