import { expect, test } from '@playwright/test';
import { BASE, freshTotp, loginAs, noHorizontalScroll } from '../helpers/auth';

test.describe.configure({ mode: 'serial' });

test('admin creates a student, then changes a role with step-up; audit shows it', async ({ page }) => {
  await loginAs(page, 'admin@zoomix.academy');
  await page.goto(`${BASE()}/ar/app/admin/users/new`);
  await page.locator('#role').selectOption('INSTRUCTOR');
  const stamp = Date.now().toString().slice(-7);
  await page.locator('#nameAr').fill('مدرب تجريبي');
  await page.locator('#nameEn').fill('E2E Instructor');
  await page.locator('#phone').fill(`012${stamp}9`.slice(0, 11));
  await page.locator('#email').fill(`e2e-${stamp}@zoomix.academy`);
  await page.locator('form button[type=submit]').click();
  await page.waitForURL(/\/ar\/app\/admin\/users\/(?!new$)[a-z0-9]+$/);
  // change role → step-up dialog
  await page.locator('#role').selectOption('HEAD_INSTRUCTOR');
  await page.locator('#reason').fill('E2E promotion test');
  await page.getByRole('button', { name: 'حفظ التغييرات' }).click();
  await page.locator('#su-password').fill('Zoomix@2026');
  await page.locator('#su-code').fill(await freshTotp('zoomix:admin@zoomix.academy'));
  await page.getByRole('dialog').getByRole('button', { name: 'تأكيد' }).click();
  await expect(page.getByText('تم حفظ الصلاحيات')).toBeVisible();
  await page.goto(`${BASE()}/ar/app/admin/audit?module=users`);
  await expect(page.getByText('E2E promotion test').first()).toBeVisible();
});

test('manager opens a group with the wizard (preview → create)', async ({ page }) => {
  await loginAs(page, 'manager@zoomix.academy');
  await page.goto(`${BASE()}/ar/app/manager/groups/new`);
  await page.locator('#g-level').selectOption({ index: 3 });
  await page.locator('#g-branch').selectOption({ index: 0 });
  // online + no instructor → no room/instructor resources, so repeated runs never collide
  await page.locator('#g-mode').selectOption('ONLINE');
  await page.locator('#g-url').fill('https://meet.example.com/e2e');
  // a different future week per run so re-runs don't collide with groups created by earlier runs
  const d = new Date(Date.now() + (120 + (Math.floor(Date.now() / 60_000) % 900) * 7) * 86400_000);
  // move to a Sunday so the default Sun/Tue pattern starts on it
  d.setUTCDate(d.getUTCDate() + ((7 - d.getUTCDay()) % 7));
  await page.locator('#g-start').fill(d.toISOString().slice(0, 10));
  await page.locator('[id^="g-"]').first().focus();
  // pick a late slot to avoid seed conflicts
  const times = page.locator('input[type=time]');
  for (let i = 0; i < (await times.count()); i += 2) {
    await times.nth(i).fill('08:00');
    await times.nth(i + 1).fill('09:30');
  }
  await page.getByRole('button', { name: 'معاينة المحاضرات والتعارضات' }).click();
  await expect(page.getByText(/محاضرة · تنتهي/)).toBeVisible();
  await page.getByRole('button', { name: 'إنشاء المجموعة' }).click();
  await page.waitForURL(/\/ar\/app\/manager\/groups\/(?!new$)[a-z0-9]+$/);
  await expect(page.locator('h1')).toContainText('G-');
});

test('head assigns an instructor on a group', async ({ page }) => {
  await loginAs(page, 'head@zoomix.academy');
  await page.goto(`${BASE()}/ar/app/head/groups?q=G-UX2-ON-01`);
  await page.getByText('G-UX2-ON-01').first().click();
  await page.locator('#ai-inst').selectOption({ label: 'عمر خالد' });
  await page.locator('#ai-reason').fill('Assigned for next term');
  await page.locator('#ai-reason').locator('xpath=ancestor::form').getByRole('button', { name: 'حفظ' }).click();
  await expect(page.getByText('تم تعيين المدرب')).toBeVisible();
});

test('receptionist sees only own-branch students and no admin areas', async ({ page }) => {
  await loginAs(page, 'reception.nc@zoomix.academy');
  await page.goto(`${BASE()}/ar/app/reception/students?q=${encodeURIComponent('مريم')}`);
  await expect(page.getByText('مريم حسن').first()).toBeVisible();
  const res = await page.goto(`${BASE()}/ar/app/admin/users`);
  expect(res?.status()).toBe(404);
});

test('platform console: TOTP login, academies list (aggregates only)', async ({ page }) => {
  const port = process.env.E2E_PORT ?? 3100;
  await page.goto(`http://console.localhost:${port}/ar/platform/login`);
  await page.locator('#email').fill('platform@quantumsoft.dev');
  await page.locator('#password').fill('Zoomix@2026');
  await page.locator('form button[type=submit]').click();
  await page.waitForURL(/two-factor/);
  await page.locator('#code').fill(await freshTotp('platform:platform@quantumsoft.dev'));
  await page.locator('form button[type=submit]').click();
  await page.waitForURL(/\/ar\/platform$/);
  await expect(page.getByText('zoomix').first()).toBeVisible();
  await expect(page.getByText('demo2').first()).toBeVisible();
  // platform paths are not served on a tenant host
  const r = await page.request.get(`http://localhost:${port}/ar/platform`, { headers: { host: `zoomix.localhost:${port}` } });
  expect(r.status()).toBe(404);
});

test('@mobile key Phase-1 screens have no horizontal scroll at 360px', async ({ page }) => {
  await loginAs(page, 'manager@zoomix.academy');
  for (const p of ['/ar/app/manager/groups', '/ar/app/manager/programs', '/ar/app/manager/students', '/en/app/manager/groups', '/ar/app/manager/branches']) {
    await page.goto(`${BASE()}${p}`);
    expect(await noHorizontalScroll(page), p).toBe(true);
  }
});
