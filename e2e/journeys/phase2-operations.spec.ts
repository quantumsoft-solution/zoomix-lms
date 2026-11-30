import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { BASE, loginAs, noHorizontalScroll } from '../helpers/auth';

// load .env so the spec can prepare fixtures through the same tenant-scoped data layer
for (const line of fs.readFileSync('.env', 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)="?(.*?)"?$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
}

test.describe.configure({ mode: 'serial' });

/** Free seats taken by earlier e2e runs (test-created students only) so registration journeys stay repeatable. */
async function freeE2eSeats() {
  const { rootPrisma, tenantDb } = await import('../../src/server/db/prisma');
  const academy = await rootPrisma.academy.findUniqueOrThrow({ where: { slug: 'zoomix' } });
  await tenantDb(academy.id).enrollment.updateMany({ where: { status: 'ACTIVE', group: { code: 'G-GD1-NC-07' }, student: { OR: [{ nameAr: 'ليلى سمير' }, { nameAr: { startsWith: 'سلمى اختبار' } }] } }, data: { status: 'WITHDRAWN' } });
}


test('J-R1: walk-in registration with installments, discount and first payment in < 5 minutes', async ({ page }) => {
  await freeE2eSeats();
  const t0 = Date.now();
  await loginAs(page, 'reception.nc@zoomix.academy');
  await page.goto(`${BASE()}/ar/app/reception/register`);
  const stamp = String(Date.now()).slice(-8);
  await page.locator('#r-ar').fill('ليلى سمير');
  await page.locator('#r-en').fill('Laila Samir');
  await page.locator('#r-phone').fill(`10${stamp}`);
  await page.getByTestId('reg-consent').locator('input').check(); // PDPL consent (Phase 6)
  await page.getByRole('button', { name: 'التالي' }).click();
  await page.locator('#r-prog').selectOption({ label: 'GD · التصميم الجرافيكي' });
  await page.locator('#r-level').selectOption({ index: 0 });
  await page.getByRole('button', { name: 'التالي' }).click();
  await page.locator('button:has-text("G-GD1-NC-07"):not([disabled])').first().click();
  await page.getByRole('button', { name: 'التالي' }).click();
  await page.locator('#r-dtype').selectOption('PERCENT');
  await page.locator('#r-dval').fill('10');
  await page.locator('#r-dreason').fill('Early bird');
  await page.getByRole('button', { name: 'إتمام التسجيل' }).click();
  await expect(page.getByText('تم التسجيل بنجاح')).toBeVisible();
  expect(Date.now() - t0).toBeLessThan(5 * 60_000);
  const receipt = page.getByRole('link', { name: 'طباعة الإيصال' });
  const href = await receipt.getAttribute('href');
  await page.goto(`${BASE()}${href}`);
  await expect(page.getByText(/RCP-NC-\d{4}-\d{6}/)).toBeVisible();
  await expect(page.getByText('جنيه مصري لا غير')).toBeVisible();
});

test('J-I2: instructor takes attendance in < 30 seconds', async ({ page }) => {
  // fixture: a session for Karim's group starting now (within the recording window)
  const { rootPrisma, tenantDb } = await import('../../src/server/db/prisma');
  const academy = await rootPrisma.academy.findUniqueOrThrow({ where: { slug: 'zoomix' } });
  const db = tenantDb(academy.id);
  const g = await db.group.findFirstOrThrow({ where: { code: 'G-GD1-NC-07' } });
  const s = await db.session.create({ data: { groupId: g.id, index: 99, date: new Date(), startAt: new Date(Date.now() - 5 * 60_000), endAt: new Date(Date.now() + 115 * 60_000), instructorId: g.instructorId } });
  await loginAs(page, 'karim@zoomix.academy');
  const t0 = Date.now();
  await page.goto(`${BASE()}/ar/app/instructor/sessions/${s.id}`);
  await page.getByRole('button', { name: 'الكل حاضر' }).click();
  await page.getByRole('radiogroup').first().getByRole('radio', { name: 'غائب' }).click();
  await page.getByRole('button', { name: 'حفظ الحضور' }).click();
  await expect(page.getByText('تم حفظ الحضور')).toBeVisible();
  expect(Date.now() - t0).toBeLessThan(30_000);
  const saved = await db.attendance.count({ where: { sessionId: s.id } });
  expect(saved).toBeGreaterThan(5);
  expect((await db.session.findFirstOrThrow({ where: { id: s.id } })).status).toBe('HELD');
  // clean up the fixture so it doesn't collide with later runs (audit rows stay — append-only by design)
  await db.attendance.deleteMany({ where: { sessionId: s.id } });
  await db.session.delete({ where: { id: s.id } });
});

test('J-R3: receptionist records an installment from the student file → receipt', async ({ page, context }) => {
  await loginAs(page, 'reception.nc@zoomix.academy');
  await page.goto(`${BASE()}/ar/app/reception/students?q=${encodeURIComponent('مريم')}`);
  await page.getByText('مريم حسن').first().click();
  await page.waitForURL(/students\/[a-z0-9]+/);
  await page.goto(`${page.url().split('?')[0]}?tab=dues`);
  const amount = page.locator('input[id^="pa-"]').first();
  await amount.fill('100');
  const popup = context.waitForEvent('page');
  await page.getByRole('button', { name: 'تسجيل دفعة' }).first().click();
  const receipt = await popup;
  await receipt.waitForLoadState();
  await expect(receipt.getByText(/RCP-NC-\d{4}-\d{6}/)).toBeVisible();
});

test('J-S11 → J-R2: public request lands in the branch inbox', async ({ page }) => {
  await page.goto(`${BASE()}/ar/register`);
  const name = `زائر ${String(Date.now()).slice(-5)}`;
  await page.locator('#name').fill(name);
  await page.locator('#phone').fill('1012345670');
  await page.locator('#preferredBranchId').selectOption({ label: 'مدينة نصر' });
  await page.locator('input[name=consent]').check(); // PDPL consent (Phase 6)
  await page.getByRole('button', { name: 'إرسال الطلب' }).click();
  await expect(page.getByText('تم استلام طلبك')).toBeVisible();
  await loginAs(page, 'reception.nc@zoomix.academy');
  await page.goto(`${BASE()}/ar/app/reception/requests`);
  await expect(page.getByText(name)).toBeVisible();
});

test('receptionist crawler: no route outside reception, no academic data (docs/02 §4)', async ({ page }) => {
  await loginAs(page, 'reception.nc@zoomix.academy');
  const manifest = JSON.parse(fs.readFileSync('.next/app-path-routes-manifest.json', 'utf8')) as Record<string, string>;
  const routes = [...new Set(Object.values(manifest))].filter((r) => !r.includes('[...') && !r.startsWith('/_') && !r.includes('/dev/') && !r.includes('/platform'));
  // Academic DATA shapes (JSON keys in HTML/RSC payloads), not UI words: i18n catalogs and CSS classes are fine.
  const FORBIDDEN = /\\?"(gradeSchemeSnapshot|gradeScheme|scorePercent|totalPercent|awardedPoints|manualScore|autoScore|rubricId|indicatorScores|manualReviewScore)\\?"\s*:/;
  let checked = 0;
  const port = process.env.E2E_PORT ?? 3100;
  const cookie = (await page.context().cookies(BASE())).map((c) => `${c.name}=${c.value}`).join('; ');
  for (const r of routes) {
    const path = r.replace('[locale]', 'ar').replace(/\[[^\]]+\]/g, 'x0000000000000000000000x');
    // Node can't resolve *.localhost → hit localhost with the tenant Host header and the session cookie
    const res = await page.request.get(`http://localhost:${port}${path}`, { maxRedirects: 0, headers: { host: `zoomix.localhost:${port}`, cookie } });
    const body = await res.text();
    if (/^\/ar\/app\/(admin|manager|head|instructor|student)(\/|$)/.test(path)) expect(res.status(), path).toBe(404);
    if (path.startsWith('/ar/app/reception') || path.startsWith('/api/')) expect(body, path).not.toMatch(FORBIDDEN);
    checked++;
  }
  expect(checked).toBeGreaterThan(40);
});

test('@mobile Phase-2 screens at 360px have no horizontal scroll', async ({ page }) => {
  await loginAs(page, 'reception.nc@zoomix.academy');
  for (const p of ['/ar/app/reception', '/ar/app/reception/register', '/ar/app/reception/payments', '/ar/app/reception/requests', '/ar/app/reception/rooms', '/ar/app/reception/schedule', '/en/app/reception']) {
    await page.goto(`${BASE()}${p}`);
    expect(await noHorizontalScroll(page), p).toBe(true);
  }
  await page.context().clearCookies();
  await loginAs(page, 'mariam@student.zoomix.academy');
  for (const p of ['/ar/app/student', '/ar/app/student/dues', '/ar/app/student/schedule']) {
    await page.goto(`${BASE()}${p}`);
    expect(await noHorizontalScroll(page), p).toBe(true);
  }
});
