import AxeBuilder from '@axe-core/playwright';
import { test } from '@playwright/test';
import { BASE, loginAs } from '../helpers/auth';
// Diagnostic only (@perf excluded from normal runs): print color-contrast pairs for a few pages.
test('@perf axe dump', async ({ page }) => {
  const dump = async (p: string) => {
    await page.goto(`${BASE()}${p}`);
    await page.waitForLoadState('networkidle');
    const r = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
    const seen = new Set<string>();
    for (const v of r.violations) for (const n of v.nodes) {
      const d = n.any[0]?.data as { fgColor: string; bgColor: string; contrastRatio: number } | undefined;
      const k = `${d?.fgColor}/${d?.bgColor}`;
      if (seen.has(k)) continue;
      seen.add(k);
      console.log(p, k, d?.contrastRatio, n.html.slice(0, 140));
    }
  };
  await dump('/ar/login');
  await loginAs(page, 'manager@zoomix.academy');
  for (const p of ['/ar/app/manager', '/ar/app/manager/rooms', '/ar/app/manager/surveys', '/ar/app/manager/schedule', '/ar/app/manager/audit', '/ar/app/manager/students', '/ar/app/manager/payments']) await dump(p);
  await loginAs(page, 'head@zoomix.academy');
  for (const p of ['/ar/app/head/kpis', '/ar/app/head/surveys', '/ar/app/head/approvals']) await dump(p);
});
