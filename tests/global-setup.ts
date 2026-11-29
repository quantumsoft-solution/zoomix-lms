import { execSync } from 'node:child_process';


/**
 * Apply pending migrations to the dedicated test DB (owner role) — non-destructive. Tests then connect as
 * zoomix_app (RLS on) and isolate themselves by creating fresh academies (no resets needed).
 */
export default function setup() {

  const env = { ...process.env };
  loadDotEnv(env);
  execSync('npx prisma migrate deploy', {
    stdio: 'pipe',
    env: { ...env, DATABASE_URL: env.TEST_DATABASE_URL, MIGRATE_DATABASE_URL: env.TEST_MIGRATE_DATABASE_URL },
  });
}

function loadDotEnv(env: NodeJS.ProcessEnv) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fs = require('node:fs') as typeof import('node:fs');
  if (!fs.existsSync('.env')) return;
  for (const line of fs.readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)="?(.*?)"?$/);
    if (m && env[m[1]] === undefined) env[m[1]] = m[2];
  }
}
