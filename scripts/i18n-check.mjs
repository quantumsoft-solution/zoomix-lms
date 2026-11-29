#!/usr/bin/env node
// Fails if ar.json and en.json don't have the same key set.
import fs from 'node:fs';
const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, p + k + '.') : [p + k]));
const ar = new Set(flat(JSON.parse(fs.readFileSync('src/messages/ar.json', 'utf8'))));
const en = new Set(flat(JSON.parse(fs.readFileSync('src/messages/en.json', 'utf8'))));
const missEn = [...ar].filter((k) => !en.has(k));
const missAr = [...en].filter((k) => !ar.has(k));
if (missEn.length || missAr.length) {
  console.error('Missing in en:', missEn, '\nMissing in ar:', missAr);
  process.exit(1);
}
console.log(`i18n OK — ${ar.size} keys`);
