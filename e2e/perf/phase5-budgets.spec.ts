import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { BASE, loginAs } from '../helpers/auth';

/**
 * Phase 5 performance pass (docs/13 §6) — run against the large seed (zoomix_perf: 3 academies × 5k students):
 *   E2E_PORT=3300 E2E_TOTP_FILE=… npx playwright test -c <perf config> e2e/perf/phase5-budgets.spec.ts
 * Server TTFB p95 over N loads of every sidebar screen per role (first load = warm-up, excluded).
 * Budget: pages p95 < 300 ms, reports p95 < 1 s. Results → reports/perf-phase5.json.
 */
const N = Number(process.env.PERF_RUNS ?? 12);
const ROLES = [
  ['admin', 'admin@zoomix.academy'],
  ['manager', 'manager@zoomix.academy'],
  ['head', 'head@zoomix.academy'],
  ['instructor', 'karim@zoomix.academy'],
  ['reception', 'reception.nc@zoomix.academy'],
  ['student', 'mariam@student.zoomix.academy'],
] as const;

const rows: { role: string; path: string; p50: number; p95: number; budget: number }[] = [];

for (const [area, email] of ROLES) {
  test(`@perf budgets: ${area}`, async ({ page }) => {
    test.setTimeout(600_000);
    await loginAs(page, email);
    const hrefs = [...new Set(await page.locator('aside nav a[href*="/app/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? '')))].filter((h) => h.startsWith(`/ar/app/${area}`));
    const over: string[] = [];
    for (const h of hrefs) {
      const ttfb: number[] = [];
      for (let i = 0; i <= N; i++) {
        await page.goto(`${BASE()}${h}`, { waitUntil: 'commit' });
        const v = await page.evaluate(() => {
          const n = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
          return n.responseStart - n.requestStart;
        });
        if (i > 0) ttfb.push(v);
      }
      ttfb.sort((a, b) => a - b);
      const p = (q: number) => Math.round(ttfb[Math.min(ttfb.length - 1, Math.ceil(q * ttfb.length) - 1)]);
      const budget = h.includes('/reports') ? 1000 : 300;
      rows.push({ role: area, path: h, p50: p(0.5), p95: p(0.95), budget });
      console.log(`${area.padEnd(10)} ${h.padEnd(40)} p50=${p(0.5)}ms p95=${p(0.95)}ms`);
      if (p(0.95) >= budget) over.push(`${h} p95=${p(0.95)}ms ≥ ${budget}ms`);
    }
    fs.mkdirSync('reports', { recursive: true });
    fs.writeFileSync('reports/perf-phase5.json', JSON.stringify(rows, null, 2));
    expect(over, over.join('\n')).toEqual([]);
  });
}
