/** Readiness checks (docs/14 §6) shared by /api/health/ready and the public status page. Never leaks error details. */
import { rootPrisma } from '../db/prisma';
import { withTimeout } from '../reliability/timeout';

async function check(name: 'db' | 'storage' | 'queue', fn: () => Promise<unknown>) {
  const t0 = Date.now();
  try {
    await withTimeout(fn(), 2000, name);
    return { name, ok: true, ms: Date.now() - t0 };
  } catch {
    return { name, ok: false, ms: Date.now() - t0 };
  }
}

export async function readiness() {
  const checks = await Promise.all([
    check('db', () => rootPrisma.$queryRaw`SELECT 1`),
    check('storage', async () => {
      const ep = process.env.S3_ENDPOINT;
      if (!ep) return; // DB storage driver (D45) — covered by the db check
      const r = await fetch(ep, { method: 'HEAD', signal: AbortSignal.timeout(2000) }).catch(() => null);
      if (!r) throw new Error('storage unreachable');
    }),
    check('queue', () => rootPrisma.$queryRaw`SELECT 1`), // pg-boss lives in the same Postgres
  ]);
  return { ok: checks.every((c) => c.ok), checks };
}
