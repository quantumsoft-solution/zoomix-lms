/** Log in on staging (bypass header) as student / instructor / reception and write k6 env → reports/k6-staging.env (0600). */
import fs from 'node:fs';
import os from 'node:os';
import { chromium } from '@playwright/test';

const f = fs.readFileSync(`${os.homedir()}/.zoomix-lms-secrets/staging-db.env`, 'utf8');
const v = (k: string) => (f.match(new RegExp(`^${k}="?([^"\\n]*)`, 'm')) ?? [])[1] ?? '';
const BASE = process.env.STG_BASE ?? 'https://zoomix-lms-staging.vercel.app';
(async () => {
  const b = await chromium.launch();
  const out: Record<string, string> = { BYPASS: v('STG_BYPASS') };
  for (const [k, email] of [['STUDENT', 'mariam@student.zoomix.academy'], ['INSTRUCTOR', 'karim@zoomix.academy'], ['RECEPTION', 'reception.nc@zoomix.academy']] as const) {
    const ctx = await b.newContext({ extraHTTPHeaders: { 'x-vercel-protection-bypass': v('STG_BYPASS') } });
    const p = await ctx.newPage();
    await p.goto(`${BASE}/ar/login`);
    await p.locator('#identifier').fill(email);
    await p.locator('#password').fill(v('STG_DEMO_PASSWORD'));
    await p.locator('form button[type=submit]').click();
    await p.waitForURL(/\/app\//, { timeout: 30_000 });
    if (k === 'INSTRUCTOR') {
      await p.goto(`${BASE}/ar/app/instructor/schedule`);
      out.SESSION_ID = ((await p.locator('a[href*="/instructor/sessions/"]').first().getAttribute('href')) ?? '').split('/sessions/')[1]?.split(/[?#]/)[0] ?? '';
    }
    const c = (await ctx.cookies()).find((x) => x.name.endsWith('zmx_session'))!;
    out.COOKIE_NAME = c.name;
    out[k] = c.value;
    await ctx.close();
  }
  await b.close();
  fs.writeFileSync('reports/k6-staging.env', Object.entries(out).map(([a, c]) => `${a}=${c}`).join('\n') + '\n', { mode: 0o600 });
  console.log('ok', Object.keys(out).join(','));
})();
