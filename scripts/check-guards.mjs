#!/usr/bin/env node
// docs/12 AC-1: every Server Action file and route handler must go through a guard.
import fs from 'node:fs';
import path from 'node:path';

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const files = walk('src/app');
const GUARDS = /\b(defineAction|guardedRoute|requireTenant|getSession|requireUserCtx|getPlatformSession|assertPlatformHost)\b/;
// cron is guarded by a constant-time CRON_SECRET bearer check (not a user session)
const PUBLIC_ROUTES = new Set(['src/app/api/health/live/route.ts', 'src/app/api/health/ready/route.ts', 'src/app/robots.ts', 'src/app/api/cron/jobs/route.ts', 'src/app/api/files/route.ts', 'src/app/api/support/enter/route.ts', 'src/app/api/csp-report/route.ts']);
// /api/csp-report: browsers send violation reports unauthenticated; capped + rate-limited, stores nothing (docs/12 §5)
// /api/support/enter: the single-use 2-minute code minted after platform TOTP step-up IS the credential (docs/15 §5)
// /api/files is guarded by an HMAC-signed, 5-minute, tenant-prefixed token minted only after a scoped check
const problems = [];
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  const isAction = /^['"]use server['"]/m.test(src);
  const isRoute = /\/route\.ts$/.test(f);
  if (!isAction && !isRoute) continue;
  if (PUBLIC_ROUTES.has(f)) continue;
  if (!GUARDS.test(src)) problems.push(`${f}: no guard (defineAction/guardedRoute/requireTenant/getSession/...)`);
  if (isAction) {
    // every exported function in an action file must be a defineAction() result or reference a guard in its body
    const guardedConsts = [...src.matchAll(/const (\w+) = defineAction\(/g)].map((m) => m[1]);
    const usesGuardedConst = (body) => guardedConsts.some((c) => new RegExp(`\\b${c}\\(`).test(body));
    const fns = [...src.matchAll(/export async function (\w+)\s*\([^)]*\)[^{]*\{([\s\S]*?)\n\}/g)];
    for (const [, name, body] of fns) if (!GUARDS.test(body) && !/platformMutation\(/.test(body) && !usesGuardedConst(body)) problems.push(`${f}: export ${name} has no guard in its body`);
  }
}
if (problems.length) {
  console.error('check-guards failed:\n' + problems.join('\n'));
  process.exit(1);
}
console.log(`check-guards OK — ${files.filter((f) => /route\.ts$|actions\.ts$/.test(f)).length} files`);
