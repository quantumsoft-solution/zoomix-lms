/** Prints the current TOTP code for a seeded demo account (DECISIONS D29). Dev only. Usage: pnpm demo:otp <email> */
import fs from 'node:fs';
import { totpNow } from '../src/server/security/totp';

if (process.env.NODE_ENV === 'production') throw new Error('demo:otp is dev-only');
const email = process.argv[2];
const secrets: Record<string, string> = fs.existsSync('.demo-totp.json') ? JSON.parse(fs.readFileSync('.demo-totp.json', 'utf8')) : {};
const entries = Object.entries(secrets).filter(([k]) => !email || k.endsWith(`:${email}`));
if (!entries.length) {
  console.error('No demo TOTP secret found. Run pnpm db:seed first. Known:', Object.keys(secrets).join(', '));
  process.exit(1);
}
const left = 30 - (Math.floor(Date.now() / 1000) % 30);
for (const [k, s] of entries) console.log(`${k.padEnd(48)} ${totpNow(s)}   (valid ${left}s)`);
