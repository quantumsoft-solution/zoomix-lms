import { expect, test } from '@playwright/test';
import { BASE, loginAs } from '../helpers/auth';

const ROLES = [
  { email: 'admin@zoomix.academy', area: 'admin', must: ['/app/admin/users', '/app/admin/settings', '/app/admin/audit'], mustNot: [] as string[] },
  { email: 'manager@zoomix.academy', area: 'manager', must: ['/app/manager/payments', '/app/manager/audit'], mustNot: ['/settings'] },
  { email: 'head@zoomix.academy', area: 'head', must: ['/app/head/approvals', '/app/head/kpis'], mustNot: ['/payments', '/requests'] },
  { email: 'karim@zoomix.academy', area: 'instructor', must: ['/app/instructor/groups', '/app/instructor/schedule'], mustNot: ['/payments', '/approvals'] },
  { email: 'reception.nc@zoomix.academy', area: 'reception', must: ['/app/reception/register', '/app/reception/payments'], mustNot: ['/grades', '/approvals', '/kpis', '/surveys'] },
  { email: 'mariam@student.zoomix.academy', area: 'student', must: ['/app/student/grades', '/app/student/dues'], mustNot: ['/payments', '/reports'] },
];

for (const r of ROLES) {
  test(`${r.area}: logs in and sees only its sidebar`, async ({ page }) => {
    await loginAs(page, r.email);
    await expect(page).toHaveURL(new RegExp(`/ar/app/${r.area}$`));
    const hrefs = await page.locator('aside nav a').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
    for (const m of r.must) expect(hrefs.some((h) => h.endsWith(m)), `has ${m}`).toBe(true);
    for (const m of r.mustNot) expect(hrefs.some((h) => h.includes(m)), `no ${m}`).toBe(false);
    expect(hrefs.every((h) => h.startsWith(`/ar/app/${r.area}`))).toBe(true);
  });
}

test('other role areas are 404 (route hidden + server enforced)', async ({ page }) => {
  await loginAs(page, 'reception.nc@zoomix.academy');
  for (const p of ['/ar/app/admin', '/ar/app/head/approvals', '/ar/app/reception/grades']) {
    const res = await page.goto(`${BASE()}${p}`);
    expect(res?.status(), p).toBe(404);
  }
});

test('RTL Arabic and LTR English shells', async ({ page }) => {
  await loginAs(page, 'karim@zoomix.academy');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await page.goto(`${BASE()}/en/app/instructor`);
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Today');
});

test('session cookie from academy A is not accepted on academy B', async ({ page, context, request }) => {
  await loginAs(page, 'karim@zoomix.academy');
  const cookies = await context.cookies(BASE('zoomix'));
  const session = cookies.find((c) => c.name.endsWith('zmx_session'))!;
  expect(session).toBeTruthy();
  const cookie = `${session.name}=${session.value}`;
  // control: the token works on its own academy
  const port = process.env.E2E_PORT ?? 3100;
  const own = await request.get(`http://localhost:${port}/ar/app/instructor`, { headers: { cookie, host: `zoomix.localhost:${port}` }, maxRedirects: 0 });
  expect(own.status()).toBe(200);
  // browsers never send it to demo2 (host-only cookie) — simulate an attacker replaying the raw token there
  const other = await request.get(`http://localhost:${port}/ar/app/instructor`, { headers: { cookie, host: `demo2.localhost:${port}` }, maxRedirects: 0 });
  expect(other.status()).toBe(307);
  expect(other.headers()['location']).toContain('/ar/login');
});

test('mandatory 2FA: admin cannot reach the app with password only', async ({ page }) => {
  await page.goto(`${BASE()}/ar/login`);
  await page.locator('#identifier').fill('admin@zoomix.academy');
  await page.locator('#password').fill('Zoomix@2026');
  await page.locator('form button[type=submit]').click();
  await page.waitForURL(/two-factor/);
  const res = await page.goto(`${BASE()}/ar/app/admin`);
  expect(page.url()).toContain('/two-factor');
  expect(res?.status()).toBeLessThan(500);
});

test('@mobile student shell at 360px: bottom tabs, no horizontal scroll', async ({ page }) => {
  await loginAs(page, 'mariam@student.zoomix.academy');
  await expect(page.locator('nav.fixed.bottom-0 a')).toHaveCount(5);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.goto(`${BASE()}/en/app/student`);
  const overflowEn = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflowEn).toBeLessThanOrEqual(0);
});

test('@mobile instructor shell at 360px RTL has no horizontal scroll', async ({ page }) => {
  await loginAs(page, 'karim@zoomix.academy');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('CSRF: a cross-origin Server Action call is aborted (docs/12 §5)', async ({ request }) => {
  const fs = await import('node:fs');
  const m = JSON.parse(fs.readFileSync(`${process.env.E2E_BUILD_DIR ?? '.'}/.next/server/server-reference-manifest.json`, 'utf8')) as { node: Record<string, { exportedName?: string }> };
  const id = Object.entries(m.node).find(([, v]) => v.exportedName === 'loginAction')?.[0];
  expect(id).toBeTruthy();
  const port = process.env.E2E_PORT ?? 3100;
  const call = (origin: string) =>
    request.post(`http://localhost:${port}/ar/login`, {
      headers: { host: `zoomix.localhost:${port}`, origin, 'next-action': id!, 'content-type': 'text/plain;charset=UTF-8' },
      data: '[{},"$K1"]',
      maxRedirects: 0,
    });
  expect((await call('https://evil.example')).status()).not.toBe(200);
  expect((await call(`http://zoomix.localhost:${port}`)).status()).toBe(200);
});
