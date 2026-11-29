import { rootPrisma } from '@/server/db/prisma';
import { withTimeout } from '@/server/reliability/timeout';

export const dynamic = 'force-dynamic';

async function check(name: string, fn: () => Promise<unknown>) {
  const t0 = Date.now();
  try {
    await withTimeout(fn(), 2000, name);
    return { name, ok: true, ms: Date.now() - t0 };
  } catch {
    return { name, ok: false, ms: Date.now() - t0 };
  }
}

/** Readiness: DB, storage, queue (docs/14 §6). Never leaks error details. */
export async function GET() {
  const checks = await Promise.all([
    check('db', () => rootPrisma.$queryRaw`SELECT 1`),
    check('storage', async () => {
      const ep = process.env.S3_ENDPOINT;
      if (!ep) return;
      const r = await fetch(ep, { method: 'HEAD', signal: AbortSignal.timeout(2000) }).catch(() => null);
      if (!r) throw new Error('storage unreachable');
    }),
    check('queue', () => rootPrisma.$queryRaw`SELECT 1`), // pg-boss lives in the same Postgres
  ]);
  const ok = checks.every((c) => c.ok);
  return Response.json({ status: ok ? 'ok' : 'degraded', checks }, { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
