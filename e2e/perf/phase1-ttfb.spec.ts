import { test } from '@playwright/test';
import { BASE, loginAs } from '../helpers/auth';

/** Rough server-timing check (docs/13 §6): p95 TTFB of key Phase-1 pages over 10 loads each. Not part of CI gate yet. */
test('@perf phase-1 page TTFB', async ({ page }) => {
  await loginAs(page, 'head@zoomix.academy');
  const pages = ['/ar/app/head', '/ar/app/head/groups', '/ar/app/head/programs', '/ar/app/head/branches'];
  for (const p of pages) {
    const ttfb: number[] = [];
    for (let i = 0; i < 10; i++) {
      await page.goto(`${BASE()}${p}`);
      ttfb.push(await page.evaluate(() => {
        const n = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
        return n.responseStart - n.requestStart;
      }));
    }
    ttfb.sort((a, b) => a - b);
    console.log(`${p.padEnd(28)} p50=${Math.round(ttfb[4])}ms p95=${Math.round(ttfb[9])}ms`);
  }
});
