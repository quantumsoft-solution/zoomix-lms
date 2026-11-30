import { readiness } from '@/server/observability/health';

export const dynamic = 'force-dynamic';

/** Readiness: DB, storage, queue (docs/14 §6). Never leaks error details. */
export async function GET() {
  const { ok, checks } = await readiness();
  return Response.json({ status: ok ? 'ok' : 'degraded', checks }, { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
