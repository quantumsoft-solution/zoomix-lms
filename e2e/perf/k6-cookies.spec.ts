import fs from 'node:fs';
import { test } from '@playwright/test';
import { BASE, loginAs } from '../helpers/auth';

/** Helper for ops/k6/peak.js: log in as the three peak roles and write their session cookies (never committed). */
test('@perf k6 cookies', async ({ browser }) => {
  const out: Record<string, string> = {};
  for (const [k, email] of [['STUDENT', 'mariam@student.zoomix.academy'], ['INSTRUCTOR', 'karim@zoomix.academy'], ['RECEPTION', 'reception.nc@zoomix.academy']] as const) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await loginAs(page, email);
    if (k === 'INSTRUCTOR') {
      await page.goto(`${BASE()}/ar/app/instructor/schedule`);
      const href = await page.locator('a[href*="/instructor/sessions/"]').first().getAttribute('href');
      out.SESSION_ID = href?.split('/sessions/')[1]?.split(/[?#]/)[0] ?? '';
    }
    const c = (await ctx.cookies()).find((x) => x.name.endsWith('zmx_session'))!;
    out.COOKIE_NAME = c.name;
    out[k] = c.value;
    await ctx.close();
  }
  fs.mkdirSync('reports', { recursive: true });
  fs.writeFileSync('reports/k6.env', Object.entries(out).map(([k, v]) => `${k}=${v}`).join('\n') + '\n', { mode: 0o600 });
});
