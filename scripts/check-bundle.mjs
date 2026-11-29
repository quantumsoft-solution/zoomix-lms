#!/usr/bin/env node
// docs/13 §5: ≤ 200 KB JS (gzip) per route. Run after `next build`.
// Route JS = page chunks ∪ every ancestor layout's chunks ∪ rootMainFiles (what the browser loads up front).
// Dynamically imported chunks (Recharts, exam player) are excluded by design — they load on demand.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const BUDGET = Number(process.env.BUNDLE_BUDGET_KB ?? 200) * 1024;
const NEXT = '.next';
const app = JSON.parse(fs.readFileSync(path.join(NEXT, 'app-build-manifest.json'), 'utf8')).pages;
const build = JSON.parse(fs.readFileSync(path.join(NEXT, 'build-manifest.json'), 'utf8'));
const root = build.rootMainFiles ?? [];
const sizeCache = new Map();
const gz = (f) => {
  if (!sizeCache.has(f)) {
    const p = path.join(NEXT, f);
    sizeCache.set(f, f.endsWith('.js') && fs.existsSync(p) ? zlib.gzipSync(fs.readFileSync(p)).length : 0);
  }
  return sizeCache.get(f);
};
const rows = [];
for (const [entry, files] of Object.entries(app)) {
  if (!entry.endsWith('/page')) continue;
  const parts = entry.split('/').slice(1, -1);
  const all = new Set([...root, ...files]);
  for (let i = 0; i <= parts.length; i++) for (const f of app[`/${[...parts.slice(0, i), 'layout'].join('/')}`.replace('//', '/')] ?? []) all.add(f);
  const total = [...all].reduce((s, f) => s + gz(f), 0);
  rows.push({ route: entry.replace(/\/page$/, '') || '/', kb: Math.round(total / 102.4) / 10 });
}
rows.sort((a, b) => b.kb - a.kb);
const over = rows.filter((r) => r.kb * 1024 > BUDGET);
console.log(`check-bundle: ${rows.length} routes · largest ${rows[0]?.kb} KB (${rows[0]?.route}) · median ${rows[Math.floor(rows.length / 2)]?.kb} KB · budget ${BUDGET / 1024} KB gzip`);
for (const r of rows.slice(0, Number(process.env.BUNDLE_TOP ?? 8))) console.log(`  ${String(r.kb).padStart(6)} KB  ${r.route}`);
if (over.length) {
  console.error(`over budget:\n${over.map((r) => `  ${r.kb} KB ${r.route}`).join('\n')}`);
  process.exit(1);
}
