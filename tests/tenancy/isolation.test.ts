/**
 * Tenant isolation (docs/15 §9). Two academies A and B with look-alike data.
 * Includes RLS at DB level with app-level checks disabled (raw tenant client, no where clauses).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';
import { rootPrisma, tenantDb, tenantTx } from '@/server/db/prisma';
import { scopeWhere } from '@/server/auth/scope';
import { login, resolveSession } from '@/server/services/auth';
import { createAcademy, createBranch, createUser, sessionUserOf, TEST_PASSWORD } from '../helpers/factory';

let A: { id: string };
let B: { id: string };

beforeAll(async () => {
  A = await createAcademy();
  B = await createAcademy();
  for (const t of [A, B]) {
    const br = await createBranch(t.id, 'NC'); // same branch code in both academies
    await createUser(t.id, 'ADMIN', { email: 'admin@same.test', phone: '01000000001' });
    await createUser(t.id, 'RECEPTIONIST', { branchId: br.id });
    await createUser(t.id, 'STUDENT', { branchId: br.id });
    await tenantDb(t.id).setting.create({ data: { key: 'academy.nameEn', value: `name-${t.id}` } });
  }
});

/** All tables that carry academyId (from the DB catalog — new tables are covered automatically). */
async function tenantTables(): Promise<string[]> {
  const rows = await rootPrisma.$queryRaw<{ relname: string }[]>`
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
      AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'academyId' AND NOT a.attisdropped)
      AND c.relname NOT IN ('PlatformAuditLog', 'ImpersonationGrant', 'MaintenanceWindow')`;
  return rows.map((r) => r.relname);
}

describe('RLS at the database level (app checks disabled)', () => {
  it('every tenant table has RLS enabled AND forced', async () => {
    const rows = await rootPrisma.$queryRaw<{ relname: string; on: boolean; forced: boolean }[]>`
      SELECT c.relname, c.relrowsecurity AS on, c.relforcerowsecurity AS forced
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'
        AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'academyId')
        AND c.relname NOT IN ('PlatformAuditLog', 'ImpersonationGrant', 'MaintenanceWindow')`;
    expect(rows.length).toBeGreaterThan(50);
    expect(rows.filter((r) => !r.on || !r.forced).map((r) => r.relname)).toEqual([]);
  });

  it('the app connects as a role that cannot bypass RLS', async () => {
    const [r] = await rootPrisma.$queryRaw<{ rolsuper: boolean; rolbypassrls: boolean }[]>`
      SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`;
    expect(r).toEqual({ rolsuper: false, rolbypassrls: false });
  });

  it('with NO tenant context every tenant table returns zero rows', async () => {
    for (const t of await tenantTables()) {
      const [{ n }] = await rootPrisma.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*)::bigint AS n FROM "${t}"`);
      expect(Number(n), t).toBe(0);
    }
  });

  it('under context A, unfiltered reads on every tenant table return only A rows', async () => {
    for (const t of await tenantTables()) {
      const rows = await tenantTx(A.id, (tx) => tx.$queryRawUnsafe<{ academyId: string }[]>(`SELECT "academyId" FROM "${t}" LIMIT 500`));
      expect(rows.every((r) => r.academyId === A.id), t).toBe(true);
    }
  });

  it('Prisma tenant client without where clauses only sees its academy', async () => {
    const users = await tenantDb(A.id).user.findMany({ take: 100 });
    expect(users.length).toBe(3);
    expect(users.every((u) => u.academyId === A.id)).toBe(true);
    const branches = await tenantDb(B.id).branch.findMany({ take: 100 });
    expect(branches.every((b) => b.academyId === B.id)).toBe(true);
  });

  it("inserting a row with B's academyId under context A is rejected (WITH CHECK)", async () => {
    await expect(
      tenantDb(A.id).branch.create({ data: { academyId: B.id, code: 'X1', nameAr: 'x', nameEn: 'x' } }),
    ).rejects.toThrow();
  });

  it("updating/deleting B's rows by id under context A affects nothing", async () => {
    const bBranch = await tenantDb(B.id).branch.findFirstOrThrow({});
    const upd = await tenantDb(A.id).branch.updateMany({ where: { id: bBranch.id }, data: { nameEn: 'pwned' } });
    expect(upd.count).toBe(0);
    const del = await tenantDb(A.id).setting.deleteMany({});
    expect(del.count).toBe(1); // only A's own setting
    expect(await tenantDb(B.id).setting.count()).toBe(1);
    await tenantDb(A.id).setting.create({ data: { key: 'academy.nameEn', value: 'restored' } });
  });

  it('audit log is append-only for the app role', async () => {
    const row = await tenantDb(A.id).auditLog.create({ data: { action: 't', module: 'auth', entityType: 'x', entityId: 'y' } });
    await expect(tenantDb(A.id).auditLog.update({ where: { id: row.id }, data: { action: 'changed' } })).rejects.toThrow();
    await expect(tenantDb(A.id).auditLog.delete({ where: { id: row.id } })).rejects.toThrow();
  });
});

describe('composite uniqueness includes academyId', () => {
  it('same email/phone/branch code can exist in A and B, but not twice in A', async () => {
    expect(await tenantDb(A.id).user.count({ where: { email: 'admin@same.test' } })).toBe(1);
    expect(await tenantDb(B.id).user.count({ where: { email: 'admin@same.test' } })).toBe(1);
    await expect(createUser(A.id, 'MANAGER', { email: 'admin@same.test' })).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
  });
});

describe('repository layer injects academyId (layer 1)', () => {
  it('scopeWhere always contains the academy', async () => {
    const admin = await tenantDb(A.id).user.findFirstOrThrow({ where: { role: 'ADMIN' } });
    const su = await sessionUserOf(A.id, admin.id);
    const w = scopeWhere(su, 'groups', 'group');
    expect(JSON.stringify(w)).toContain(A.id);
    // Even if someone queried B's data with A's scope through B's client, the explicit filter yields nothing:
    expect(await tenantDb(B.id).branch.count({ where: scopeWhere(su, 'branches', 'branch') })).toBe(0);
  });
});

describe('sessions are bound to one academy (docs/15 §3)', () => {
  it('a token minted on A is rejected on B', async () => {
    const res = await login(A.id, 'admin@same.test', TEST_PASSWORD, { ip: '10.0.0.1' }, { delay: async () => {} });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(await resolveSession(A.id, res.token)).not.toBeNull();
    expect(await resolveSession(B.id, res.token)).toBeNull();
  });
});
