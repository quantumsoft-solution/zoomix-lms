/**
 * Re-key the demo ADMIN/MANAGER TOTP secrets in a disposable *_perf / *_drill database (e.g. after the secrets file
 * was lost) and write them to reports/<db>-totp.json (gitignored, 0600) for the e2e/perf helpers (E2E_TOTP_FILE).
 * Refuses any other database.
 */
import fs from 'node:fs';
import { rootPrisma, tenantTx } from '../../src/server/db/prisma';
import { encryptField } from '../../src/server/security/crypto';
import { generateTotpSecret } from '../../src/server/security/totp';

const db = new URL(process.env.DATABASE_URL ?? 'x://x/none').pathname.slice(1);
if (!/_(perf|drill)$/.test(db)) {
  console.error(`refusing: only *_perf / *_drill databases (got "${db}")`);
  process.exit(1);
}

async function main() {
  const out: Record<string, string> = {};
  for (const a of await rootPrisma.academy.findMany({ select: { id: true, slug: true } })) {
    await tenantTx(a.id, async (tx) => {
      for (const u of await tx.user.findMany({ where: { role: { in: ['ADMIN', 'MANAGER'] }, isDemo: true, email: { not: null } }, select: { id: true, email: true } })) {
        const secret = generateTotpSecret();
        await tx.user.update({ where: { id: u.id }, data: { totpSecretEnc: encryptField(secret), totpEnabledAt: new Date(), totpLastStep: null } });
        out[`${a.slug}:${u.email}`] = secret;
      }
    });
  }
  fs.mkdirSync('reports', { recursive: true });
  const file = `reports/${db}-totp.json`;
  fs.writeFileSync(file, JSON.stringify(out, null, 2), { mode: 0o600 });
  console.log(`re-keyed ${Object.keys(out).length} accounts → ${file}`);
}
main().finally(() => rootPrisma.$disconnect());
