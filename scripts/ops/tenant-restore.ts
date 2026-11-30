/**
 * Per-tenant restore (docs/14 §4): copy ONE academy's rows from a restored backup (scratch DB) into a target DB.
 * Every tenant table carries academyId, so the extract is `WHERE "academyId" = $id`; rows are inserted parents-first
 * (FK graph from pg_catalog — there are no cycles between tenant tables, self-references load in one statement),
 * in ONE transaction on the target, with the tenant context set so FORCE RLS applies to the owner role too.
 * Refuses if the target already holds rows for that academy (restore into an emptied/purged tenant only).
 *
 *   tsx scripts/ops/tenant-restore.ts --from <backup owner URL> --to <target owner URL> --academy <slug> [--dry-run]
 */
import fs from 'node:fs';
import { PrismaClient, Prisma } from '@prisma/client';

const arg = (k: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const FROM = arg('from');
const TO = arg('to');
const SLUG = arg('academy');
const DRY = process.argv.includes('--dry-run');
// Drill only: empty the tenant in the target first (simulated loss). Allowed only on a *_drill database.
const WIPE = process.argv.includes('--wipe-target-drill');
if (WIPE && !new URL(TO ?? 'x://x/none').pathname.endsWith('_drill')) {
  console.error('refusing: --wipe-target-drill only on a *_drill database');
  process.exit(2);
}
if (!FROM || !TO || !SLUG) {
  console.error('usage: tenant-restore.ts --from <url> --to <url> --academy <slug> [--dry-run]');
  process.exit(2);
}
if (FROM === TO) {
  console.error('refusing: source equals target');
  process.exit(2);
}
const src = new PrismaClient({ datasources: { db: { url: FROM } } });
const dst = new PrismaClient({ datasources: { db: { url: TO } } });
const q = (t: string) => Prisma.raw(`"${t.replace(/"/g, '')}"`);
const SKIP = new Set(['PlatformAuditLog', 'ImpersonationGrant', 'MaintenanceWindow']);

async function tenantTables(db: PrismaClient) {
  return (
    await db.$queryRaw<{ relname: string }[]>`
      SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'
        AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'academyId' AND NOT a.attisdropped)`
  )
    .map((r) => r.relname)
    .filter((t) => !SKIP.has(t));
}

/** Parents before children (Kahn over FK edges between tenant tables). */
async function insertOrder(db: PrismaClient, tables: string[]) {
  const edges = await db.$queryRaw<{ child: string; parent: string }[]>`
    SELECT DISTINCT cl.relname AS child, pr.relname AS parent FROM pg_constraint co
    JOIN pg_class cl ON cl.oid = co.conrelid JOIN pg_class pr ON pr.oid = co.confrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace
    WHERE co.contype = 'f' AND n.nspname = 'public' AND pr.relname <> 'Academy' AND cl.relname <> pr.relname`;
  const set = new Set(tables);
  const deps = new Map(tables.map((t) => [t, new Set<string>()]));
  for (const e of edges) if (set.has(e.child) && set.has(e.parent)) deps.get(e.child)!.add(e.parent);
  const out: string[] = [];
  const done = new Set<string>();
  while (out.length < tables.length) {
    const ready = tables.filter((t) => !done.has(t) && [...deps.get(t)!].every((p) => done.has(p)));
    if (!ready.length) throw new Error(`FK cycle among: ${tables.filter((t) => !done.has(t)).join(', ')}`);
    for (const t of ready.sort()) {
      out.push(t);
      done.add(t);
    }
  }
  return out;
}

async function main() {
  const t0 = Date.now();
  const academy = (await src.$queryRaw<Record<string, unknown>[]>`SELECT row_to_json(a) AS j FROM "Academy" a WHERE slug = ${SLUG}`)[0]?.j as Record<string, unknown> | undefined;
  if (!academy) throw new Error(`academy ${SLUG} not found in the backup`);
  const id = String(academy.id);
  const tables = await insertOrder(src, await tenantTables(src));
  const counts: Record<string, number> = {};
  const extract: Record<string, unknown[]> = {};
  await src.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_academy', ${id}, true)`;
    for (const t of tables) {
      const rows = await tx.$queryRaw<{ j: unknown }[]>`SELECT row_to_json(x) AS j FROM ${q(t)} x WHERE x."academyId" = ${id}`;
      extract[t] = rows.map((r) => r.j);
      counts[t] = rows.length;
    }
  }, { timeout: 600_000 });
  const total = Object.values(counts).reduce((s, n) => s + n, 0);
  console.log(`extracted ${SLUG}: ${tables.length} tables, ${total} rows (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  if (DRY) return;

  await dst.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_academy', ${id}, true)`;
    const existing = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Academy" WHERE id = ${id}`;
    if (!existing.length) await tx.$executeRaw`INSERT INTO "Academy" SELECT * FROM json_populate_record(null::"Academy", ${JSON.stringify(academy)}::json)`;
    if (WIPE) {
      // AuditLog is append-only (trigger) even for the owner → disable it only inside this drill transaction
      await tx.$executeRaw`ALTER TABLE "AuditLog" DISABLE TRIGGER USER`;
      for (const t of [...tables].reverse()) await tx.$executeRaw`DELETE FROM ${q(t)} WHERE "academyId" = ${id}`;
      await tx.$executeRaw`ALTER TABLE "AuditLog" ENABLE TRIGGER USER`;
    }
    for (const t of tables) {
      const [{ n }] = await tx.$queryRaw<{ n: bigint }[]>`SELECT count(*)::bigint AS n FROM ${q(t)} WHERE "academyId" = ${id}`;
      if (Number(n) > 0) throw new Error(`target already has ${n} rows in ${t} for ${SLUG} — purge/empty the tenant first`);
    }
    for (const t of tables) {
      if (!extract[t].length) continue;
      await tx.$executeRaw`INSERT INTO ${q(t)} SELECT * FROM json_populate_recordset(null::${q(t)}, ${JSON.stringify(extract[t])}::json)`;
    }
    // verify inside the same transaction: any mismatch rolls everything back
    for (const t of tables) {
      const [{ n }] = await tx.$queryRaw<{ n: bigint }[]>`SELECT count(*)::bigint AS n FROM ${q(t)} WHERE "academyId" = ${id}`;
      if (Number(n) !== counts[t]) throw new Error(`verify ${t}: ${n} ≠ ${counts[t]}`);
    }
  }, { timeout: 600_000, maxWait: 60_000 });
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const line = `${new Date().toISOString()} tenant-restore PASS academy=${SLUG} tables=${tables.length} rows=${total} seconds=${secs}`;
  console.log(line);
  fs.appendFileSync('ops/restore-tests.log', `${line}\n`);
}

main()
  .catch((e) => {
    const line = `${new Date().toISOString()} tenant-restore FAIL academy=${SLUG} ${e instanceof Error ? e.message.slice(0, 200) : e}`;
    console.error(line);
    fs.appendFileSync('ops/restore-tests.log', `${line}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await src.$disconnect();
    await dst.$disconnect();
  });
