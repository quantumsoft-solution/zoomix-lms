/**
 * Tenant isolation check on a production-like dataset (docs/10 Phase 6, docs/15 §9) — RLS ONLY, app checks off:
 * raw SQL as the app role, no where clauses, every tenant table, every academy, every row (no LIMIT).
 *  1. no tenant context → 0 rows everywhere
 *  2. context A → every visible row has academyId = A, and the per-table total equals the owner's count for A
 *  3. context A → re-homing one A row to B (UPDATE academyId) is rejected by WITH CHECK
 *  4. context A → INSERT with B's academyId is rejected (Branch)
 * Usage: DATABASE_URL=…/zoomix_perf MIGRATE_DATABASE_URL=…/zoomix_perf tsx scripts/ops/tenant-isolation-check.ts
 */
import fs from 'node:fs';
import { PrismaClient } from '@prisma/client';
import { rootPrisma, tenantTx } from '../../src/server/db/prisma';

const owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
const q = (t: string) => `"${t.replace(/"/g, '')}"`;

async function main() {
  const [role] = await rootPrisma.$queryRaw<{ rolsuper: boolean; rolbypassrls: boolean; u: string }[]>`SELECT rolsuper, rolbypassrls, current_user AS u FROM pg_roles WHERE rolname = current_user`;
  if (role.rolsuper || role.rolbypassrls) throw new Error(`refusing: ${role.u} can bypass RLS — run as the app role`);
  const tables = (await rootPrisma.$queryRaw<{ relname: string }[]>`
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
      AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'academyId' AND NOT a.attisdropped)
      AND c.relname NOT IN ('PlatformAuditLog', 'ImpersonationGrant', 'MaintenanceWindow') ORDER BY 1`).map((r) => r.relname);
  const academies = await rootPrisma.academy.findMany({ select: { id: true, slug: true } });
  const fail: string[] = [];
  let rowsChecked = 0;
  // 1
  for (const t of tables) {
    const [{ n }] = await rootPrisma.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*)::bigint AS n FROM ${q(t)}`);
    if (Number(n) !== 0) fail.push(`no-context ${t}: ${n} rows visible`);
  }
  for (const a of academies) {
    const other = academies.find((x) => x.id !== a.id);
    for (const t of tables) {
      // 2 (owner role bypasses RLS → ground truth)
      const [{ n: truth }] = await owner.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*)::bigint AS n FROM ${q(t)} WHERE "academyId" = $1`, a.id);
      const [{ n, bad }] = await tenantTx(a.id, (tx) => tx.$queryRawUnsafe<{ n: bigint; bad: bigint }[]>(`SELECT count(*)::bigint AS n, count(*) FILTER (WHERE "academyId" <> current_setting('app.current_academy', true))::bigint AS bad FROM ${q(t)}`));
      rowsChecked += Number(n);
      if (Number(bad) !== 0) fail.push(`${a.slug} ${t}: ${bad} foreign rows visible`);
      if (Number(n) !== Number(truth)) fail.push(`${a.slug} ${t}: sees ${n}, owns ${truth}`);
      // 3
      if (other && Number(n) > 0) {
        const rejected = await tenantTx(a.id, async (tx) => {
          try {
            await tx.$executeRawUnsafe(`UPDATE ${q(t)} SET "academyId" = $1 WHERE ctid = (SELECT ctid FROM ${q(t)} LIMIT 1)`, other.id);
            return false;
          } catch {
            return true;
          }
        }).catch(() => true);
        if (!rejected) fail.push(`${a.slug} ${t}: re-homing a row to ${other.slug} was accepted`);
      }
    }
    // 4
    if (other) {
      const ok = await tenantTx(a.id, (tx) => tx.$executeRawUnsafe(`INSERT INTO "Branch" ("id","academyId","code","nameAr","nameEn","updatedAt") VALUES ('iso-check', $1, 'ZZ', 'x', 'x', now())`, other.id)).then(() => true).catch(() => false);
      if (ok) fail.push(`${a.slug}: insert with ${other.slug}'s academyId accepted`);
    }
  }
  const line = `${new Date().toISOString()} tenant-isolation ${fail.length ? 'FAIL' : 'PASS'} db=${new URL(process.env.DATABASE_URL!).pathname.slice(1)} academies=${academies.length} tables=${tables.length} rows=${rowsChecked}${fail.length ? ` failures=${fail.length}` : ''}`;
  console.log(line);
  for (const f of fail.slice(0, 30)) console.log('  ✗', f);
  fs.appendFileSync('ops/isolation-checks.log', `${line}\n`);
  if (fail.length) process.exitCode = 1;
}

main().finally(async () => {
  await rootPrisma.$disconnect();
  await owner.$disconnect();
});
