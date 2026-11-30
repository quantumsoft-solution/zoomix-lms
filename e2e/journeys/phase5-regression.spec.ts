import AxeBuilder from '@axe-core/playwright';
import ExcelJS from 'exceljs';
import { expect, test, type Page } from '@playwright/test';
import { BASE, loginAs, noHorizontalScroll } from '../helpers/auth';

/**
 * Phase 5 full regression per role (docs/10): every sidebar item of every role, plus the first detail page found
 * on list screens. Each page must: answer 200, render without the error boundary, log no console errors, pass
 * axe (WCAG 2 A/AA) with zero serious/critical violations, and not scroll horizontally at 360 px (@mobile run).
 */
const ROLES = [
  { email: 'admin@zoomix.academy', area: 'admin' },
  { email: 'manager@zoomix.academy', area: 'manager' },
  { email: 'head@zoomix.academy', area: 'head' },
  { email: 'karim@zoomix.academy', area: 'instructor' },
  { email: 'reception.nc@zoomix.academy', area: 'reception' },
  { email: 'mariam@student.zoomix.academy', area: 'student' },
];

const DETAIL_LINKS = ['groups/', 'students/', 'users/', 'programs/', 'courses/', 'assignments/', 'exams/', 'kpis/', 'surveys/', 'sessions/', 'requests/'];

async function audit(page: Page, path: string, errors: string[], failures: string[]) {
  errors.length = 0;
  const res = await page.goto(`${BASE()}${path}`);
  if (res?.status() !== 200) failures.push(`${path}: HTTP ${res?.status()}`);
  await page.waitForLoadState('networkidle').catch(() => {});
  if (await page.locator('[data-error-boundary]').count()) failures.push(`${path}: error boundary`);
  if (errors.length) failures.push(`${path}: console ${errors.slice(0, 2).join(' | ')}`);
  if (!(await noHorizontalScroll(page))) failures.push(`${path}: horizontal scroll at ${page.viewportSize()?.width}px`);
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  for (const v of axe.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical'))
    failures.push(`${path}: axe ${v.impact} ${v.id} (${v.nodes.length}× e.g. ${v.nodes[0]?.target.join(' ')})`);
}

for (const r of ROLES) {
  test(`@mobile regression + a11y: ${r.area}`, async ({ page }) => {
    test.setTimeout(300_000);
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 160));
    });
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
    await loginAs(page, r.email);
    // the drawer holds the nav on mobile; hrefs are in the DOM either way
    const hrefs = [...new Set(await page.locator('nav a[href*="/app/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? '')))].filter((h) => h.startsWith(`/ar/app/${r.area}`));
    expect(hrefs.length).toBeGreaterThan(2);
    const failures: string[] = [];
    const visited = new Set<string>();
    for (const h of hrefs) {
      visited.add(h);
      await audit(page, h, errors, failures);
      const detail = await page
        .locator('main a[href]')
        .evaluateAll((as, keys) => as.map((a) => a.getAttribute('href') ?? '').find((x) => keys.some((k) => x.includes(`/${k}`)) && /\/[a-z0-9]{20,}/.test(x)), DETAIL_LINKS)
        .catch(() => undefined);
      if (detail && !visited.has(detail) && detail.startsWith(`/ar/app/${r.area}`)) {
        visited.add(detail);
        await audit(page, detail, errors, failures);
      }
    }
    for (const extra of [`/ar/app/profile`, `/ar/app/notifications`]) await audit(page, extra, errors, failures);
    console.log(`${r.area}: ${visited.size + 2} pages checked`);
    expect(failures, failures.join('\n')).toEqual([]);
  });
}

test('@mobile public pages: login, register, verify — a11y', async ({ page }) => {
  const failures: string[] = [];
  const errors: string[] = [];
  for (const p of ['/ar/login', '/en/login', '/ar/register', '/ar/verify', '/ar/forgot-password', '/ar/privacy', '/en/privacy', '/ar/status']) await audit(page, p, errors, failures);
  expect(failures, failures.join('\n')).toEqual([]);
});

test('security headers on pages, APIs, files and the 404 page (docs/12 §5)', async ({ request }) => {
  for (const p of ['/ar/login', '/ar/verify', '/api/health/live', '/robots.txt', '/ar/does-not-exist']) {
    const port = process.env.E2E_PORT ?? 3100; // Node can't resolve *.localhost → send the tenant Host explicitly
    const r = await request.get(`http://localhost:${port}${p}`, { maxRedirects: 0, headers: { host: `zoomix.localhost:${port}` } });
    const h = r.headers();
    expect(h['content-security-policy'], p).toMatch(/frame-ancestors 'none'/);
    expect(h['x-content-type-options'], p).toBe('nosniff');
    expect(h['x-frame-options'], p).toBe('DENY');
    expect(h['referrer-policy'], p).toBe('strict-origin-when-cross-origin');
    expect(h['permissions-policy'], p).toContain('camera=()');
    expect(h['x-request-id'], p).toBeTruthy();
    expect(h['x-powered-by'], p).toBeUndefined();
    if (!p.startsWith('/robots')) {
      expect(h['strict-transport-security'], p).toContain('max-age=63072000');
      expect(h['cross-origin-opener-policy'], p).toBe('same-origin');
    }
    if (p.startsWith('/ar/')) expect(h['content-security-policy'], p).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
  }
});

test('data migration: admin validates a balances file and sees per-row errors, nothing imported', async ({ page }) => {
  await loginAs(page, 'admin@zoomix.academy');
  await page.goto(`${BASE()}/ar/app/admin/migration`);
  const tpl = await page.evaluate(async () => {
    const r = await fetch('/api/migration/template?kind=balances');
    return { status: r.status, type: r.headers.get('content-type') ?? '' };
  });
  expect(tpl.status).toBe(200);
  expect(tpl.type).toContain('spreadsheetml');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('balances');
  ws.addRow(['studentCode', 'groupCode', 'paidAmount']);
  ws.addRow(['NO-SUCH-STUDENT', 'GD-L1-NC-001', '100']);
  ws.addRow(['ZMX-S-2026-00002', 'NO-SUCH-GROUP', '100']);
  await page.locator('#file-balances').setInputFiles({ name: 'balances.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(await wb.xlsx.writeBuffer()) });
  await page.locator('#file-balances').locator('xpath=ancestor::form').locator('button[type=submit]').click();
  const result = page.getByTestId('migration-balances-result');
  await expect(result).toContainText('2 صف · 0 صالح · 2 خطأ');
  await expect(result).toContainText('كود طالب غير معروف');
  await expect(result.getByRole('button')).toHaveCount(0); // no confirm button when nothing is valid
});

test('receptionist cannot reach data migration (404) nor its template (403)', async ({ page }) => {
  await loginAs(page, 'reception.nc@zoomix.academy');
  expect((await page.goto(`${BASE()}/ar/app/admin/migration`))?.status()).toBe(404);
  expect(await page.evaluate(async () => (await fetch('/api/migration/template?kind=groups')).status)).toBe(403);
});

test('PDPL: admin sees data-subject requests on a student file; receptionist does not', async ({ page }) => {
  await loginAs(page, 'reception.nc@zoomix.academy');
  await page.goto(`${BASE()}/ar/app/reception/students`);
  const sHref = (await page.locator('main a[href*="/reception/students/"]:not([href$="/new"])').first().getAttribute('href'))!;
  await page.goto(`${BASE()}${sHref}`);
  await expect(page.getByText('موافقة الخصوصية')).toBeVisible();
  await expect(page.getByTestId('privacy-panel')).toHaveCount(0);
  const id = sHref.split('/students/')[1].split(/[?#]/)[0];
  await page.context().clearCookies(); // switch user
  await loginAs(page, 'admin@zoomix.academy');
  expect((await page.goto(`${BASE()}/ar/app/admin/students/${id}`))?.status()).toBe(200);
  await expect(page.getByTestId('privacy-panel')).toBeVisible();
});

test('status page reports component health without internals', async ({ page }) => {
  await page.goto(`${BASE()}/ar/status`);
  await expect(page.getByTestId('status-overall')).toBeVisible();
  const html = await page.content();
  expect(html).not.toMatch(/postgres|SELECT|stack|Error:/i);
});

test('NUL bytes in the URL are rejected with 400 (ZAP Phase 6 finding)', async ({ request }) => {
  const port = process.env.E2E_PORT ?? 3100;
  const r = await request.get(`http://localhost:${port}/ar/app/admin/groups?q=a%00b`, { maxRedirects: 0, headers: { host: `zoomix.localhost:${port}` } });
  expect(r.status()).toBe(400);
});
