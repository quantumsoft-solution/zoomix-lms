#!/usr/bin/env node
// Usage: node scripts/i18n-add.mjs <file.json>
// Input: flat object { "ns.key.sub": ["عربي", "English"], ... } — deep-merged into src/messages/{ar,en}.json
import fs from 'node:fs';
const input = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
for (const [idx, loc] of [[0, 'ar'], [1, 'en']]) {
  const p = `src/messages/${loc}.json`;
  const data = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {};
  for (const [path, vals] of Object.entries(input)) {
    const keys = path.split('.');
    let o = data;
    for (const k of keys.slice(0, -1)) o = o[k] ??= {};
    o[keys.at(-1)] = vals[idx];
  }
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + '\n');
}
console.log(`merged ${Object.keys(input).length} keys`);
