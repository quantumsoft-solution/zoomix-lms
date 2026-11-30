import fs from 'node:fs';
import { test } from '@playwright/test';
import { loginAs } from '../helpers/auth';

/** Helper for the authenticated ZAP active scan: an Admin session cookie → reports/zap.env (gitignored, 0600). */
test('@perf zap admin cookie', async ({ page, context }) => {
  await loginAs(page, process.env.ZAP_USER ?? 'admin@zoomix.academy');
  const c = (await context.cookies()).find((x) => x.name.endsWith('zmx_session'))!;
  fs.mkdirSync('reports', { recursive: true });
  fs.writeFileSync('reports/zap.env', `COOKIE=${c.name}=${c.value}\n`, { mode: 0o600 });
});
