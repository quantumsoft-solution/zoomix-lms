#!/usr/bin/env node
// docs/13 §1 module boundaries: a service may WRITE only the tables it OWNS (+ shared kernel tables).
// Cross-module reads for validation/lookups are allowed (DECISIONS D37).
import fs from 'node:fs';
import path from 'node:path';

const KERNEL = new Set(['auditLog', 'outboxEvent', 'notification', 'idempotencyKey', 'backgroundJob', 'authSession', 'passwordResetToken', 'recoveryCode', 'otpChallenge', 'emailVerification', 'setting', 'rateLimitHit']);
const KERNEL_FILES = new Set(['auth.ts', 'notifications.ts', 'badges.ts', 'lookups.ts', 'verification.ts', 'settings-admin.ts', 'audit-log.ts']);
const dir = 'src/server/services';
const problems = [];
for (const f of fs.readdirSync(dir)) {
  const p = path.join(dir, f);
  const src = fs.readFileSync(p, 'utf8');
  if (KERNEL_FILES.has(f)) continue;
  const ownsMatch = src.match(/export const OWNS = \[([^\]]*)\]/);
  if (!ownsMatch && !/import .* from '\.\/users'/.test(src)) {
    if (/\.(create|update|upsert|delete)(Many)?\(/.test(src)) problems.push(`${p}: declares no OWNS but writes`);
    continue;
  }
  const owns = new Set([...(ownsMatch?.[1] ?? '').matchAll(/'(\w+)'/g)].map((m) => m[1]));
  for (const m of src.matchAll(/\b(?:tx|db|ctx\.db)\.(\w+)\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\(/g)) {
    const model = m[1];
    if (!owns.has(model) && !KERNEL.has(model)) problems.push(`${p}: writes ${model} (not in OWNS)`);
  }
}
if (problems.length) {
  console.error('check-boundaries failed:\n' + [...new Set(problems)].join('\n'));
  process.exit(1);
}
console.log('check-boundaries OK');
