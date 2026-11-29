/**
 * Database access (docs/15 §4, DECISIONS D25).
 *
 * - `rootPrisma` — connects as `zoomix_app` WITHOUT a tenant context. Because every tenant table has FORCE RLS
 *   and the policy compares to `current_setting('app.current_academy')`, it sees ZERO tenant rows. Use it only
 *   for platform tables (Academy, PlatformUser, RateLimitHit…) in `src/server/db`, `src/server/tenancy`,
 *   `src/server/platform`.
 * - `tenantDb(academyId)` — every model operation runs as `[set_config(...,true), query]` in one transaction.
 * - `tenantTx(academyId, fn)` — interactive transaction with the tenant context set first.
 */
import { Prisma, PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { rootPrisma?: PrismaClient; tenantClients?: Map<string, TenantDb> };

function makeClient() {
  const log: Prisma.LogLevel[] = process.env.NODE_ENV === 'development' ? ['warn', 'error'] : process.env.NODE_ENV === 'test' ? [] : ['error'];
  if (process.env.PRISMA_QUERY_LOG === '1') log.push('query');
  return new PrismaClient({ log });
}

export const rootPrisma: PrismaClient = globalForPrisma.rootPrisma ?? makeClient();
if (process.env.NODE_ENV !== 'production') globalForPrisma.rootPrisma = rootPrisma;

const setTenant = (client: PrismaClient | Prisma.TransactionClient, academyId: string) =>
  client.$executeRaw`SELECT set_config('app.current_academy', ${academyId}, true)`;

function buildTenantDb(academyId: string) {
  return rootPrisma.$extends({
    name: 'tenant',
    query: {
      $allModels: {
        async $allOperations({ args, query }) {
          const [, result] = await rootPrisma.$transaction([setTenant(rootPrisma, academyId), query(args)]);
          return result;
        },
      },
    },
  });
}

/**
 * The query extension doesn't change model types, so the tenant client is typed as a TransactionClient:
 * model delegates only. NOTE: `$queryRaw`/`$executeRaw` on it are NOT tenant-wrapped — run raw SQL only
 * inside `tenantTx` / `ctx.tx`.
 */
export type TenantDb = Prisma.TransactionClient;
export type Tx = Prisma.TransactionClient;
/** Anything a repository can read/write through: tenant client or an interactive tenant transaction. */
export type Db = Prisma.TransactionClient;

const cache: Map<string, TenantDb> = globalForPrisma.tenantClients ?? new Map();
if (process.env.NODE_ENV !== 'production') globalForPrisma.tenantClients = cache;

export function tenantDb(academyId: string): TenantDb {
  if (!academyId) throw new Error('tenantDb: academyId is required');
  let c = cache.get(academyId);
  if (!c) {
    c = buildTenantDb(academyId) as unknown as TenantDb;
    if (cache.size > 500) cache.clear();
    cache.set(academyId, c);
  }
  return c;
}

export async function tenantTx<T>(
  academyId: string,
  fn: (tx: Tx) => Promise<T>,
  opts: { isolationLevel?: Prisma.TransactionIsolationLevel; timeout?: number } = {},
): Promise<T> {
  if (!academyId) throw new Error('tenantTx: academyId is required');
  return rootPrisma.$transaction(
    async (tx) => {
      await setTenant(tx, academyId);
      return fn(tx);
    },
    { timeout: opts.timeout ?? 15_000, isolationLevel: opts.isolationLevel },
  );
}
