import fs from 'node:fs';

// Load .env, then point the app at the test database (as the least-privilege role).
if (fs.existsSync('.env')) {
  for (const line of fs.readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)="?(.*?)"?$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.MIGRATE_DATABASE_URL = process.env.TEST_MIGRATE_DATABASE_URL;
Object.assign(process.env, { NODE_ENV: 'test' });
process.env.HIBP_ENABLED = 'false';
