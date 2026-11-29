import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { BASE, loginAs, noHorizontalScroll } from '../helpers/auth';

for (const line of fs.readFileSync('.env', 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)="?(.*?)"?$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
}

test.describe.configure({ mode: 'serial' });

async function db() {
  const { rootPrisma, tenantDb } = await import('../../src/server/db/prisma');
  const academy = await rootPrisma.academy.findUniqueOrThrow({ where: { slug: 'zoomix' } });
  return tenantDb(academy.id);
}

test('J-I3 → J-H1 → J-S3: instructor uploads, head approves, only then the student sees it', async ({ page }) => {
  const d = await db();
  const g = await d.group.findFirstOrThrow({ where: { code: 'G-GD1-NC-07' } });
  const title = `E2E مرجع ${Date.now().toString().slice(-6)}`;
  try {
    await loginAs(page, 'karim@zoomix.academy');
    await page.goto(`${BASE()}/ar/app/instructor/groups/${g.id}/content`);
    await page.getByRole('button', { name: 'إضافة محتوى' }).click();
    await page.locator('#ct-type').selectOption('LINK');
    await page.locator('#ct-title').fill(title);
    await page.locator('#ct-url').fill('https://example.com/e2e');
    await page.getByRole('dialog').getByRole('button', { name: 'حفظ' }).click();
    await expect(page.getByText(title)).toBeVisible();
    await page.locator('li', { hasText: title }).getByRole('button', { name: 'إرسال للاعتماد' }).click();
    await expect(page.locator('li', { hasText: title }).getByText('بانتظار الاعتماد')).toBeVisible();

    // the student cannot see it yet (also not the seeded draft)
    await page.context().clearCookies();
    await loginAs(page, 'mariam@student.zoomix.academy');
    await page.goto(`${BASE()}/ar/app/student/courses/${g.id}`);
    await expect(page.getByText('شرائح الجلسة 1')).toBeVisible();
    await expect(page.getByText(title)).toHaveCount(0);
    await expect(page.getByText('مسودة: فيديو شرح')).toHaveCount(0);

    await page.context().clearCookies();
    await loginAs(page, 'head@zoomix.academy');
    await page.goto(`${BASE()}/ar/app/head/approvals`);
    const card = page.locator('li', { hasText: title });
    await card.getByRole('button', { name: 'اعتماد' }).click();
    await expect(page.getByText(title)).toHaveCount(0);

    await page.context().clearCookies();
    await loginAs(page, 'mariam@student.zoomix.academy');
    await page.goto(`${BASE()}/ar/app/student/courses/${g.id}`);
    await expect(page.getByText(title)).toBeVisible();
  } finally {
    await d.contentItem.deleteMany({ where: { title } });
  }
});

test('J-S4: student takes an exam — server timer, autosave, no answers leaked', async ({ page }) => {
  const d = await db();
  const mariam = await d.studentProfile.findFirstOrThrow({ where: { nameEn: 'Mariam Hassan' } });
  const exam = await d.exam.findFirstOrThrow({ where: { title: 'اختبار قصير 2', group: { code: 'G-GD1-NC-07' } } });
  await d.examAttempt.deleteMany({ where: { examId: exam.id, studentId: mariam.id } });
  try {
    await loginAs(page, 'mariam@student.zoomix.academy');
    await page.goto(`${BASE()}/ar/app/student/assignments`);
    await expect(page.getByText('تكليف 2: تصميم بوستر')).toBeVisible(); // the pending assignment
    const row = page.locator('li', { hasText: 'اختبار قصير 2' });
    await row.getByRole('button', { name: 'ابدأ' }).click();
    await page.waitForURL(/\/student\/exams\//);
    const html = await page.content();
    expect(html).not.toMatch(/\\?"correct\\?"\s*:/);
    await expect(page.getByRole('timer')).toBeVisible();
    await page.getByLabel('صح').first().check();
    await page.getByRole('textbox', { name: 'الإجابة' }).fill('الهوية نظام كامل والشعار عنصر منه');
    await expect(page.getByText('تم الحفظ')).toBeVisible();
    page.once('dialog', (dl) => void dl.accept());
    await page.getByRole('button', { name: 'تسليم الاختبار' }).click();
    await expect(page.getByText('تم تسليم الاختبار')).toBeVisible();
    const a = await d.examAttempt.findFirstOrThrow({ where: { examId: exam.id, studentId: mariam.id } });
    expect(a.status).toBe('SUBMITTED'); // essay → manual queue
  } finally {
    await d.examAttempt.deleteMany({ where: { examId: exam.id, studentId: mariam.id } });
  }
});

test('J-S5: student grades show approved items only', async ({ page }) => {
  await loginAs(page, 'mariam@student.zoomix.academy');
  await page.goto(`${BASE()}/ar/app/student/grades`);
  await expect(page.getByText('تكليف 1: تحليل هوية بصرية')).toBeVisible(); // approved
  await expect(page.getByText('اختبار قصير 1')).toHaveCount(0); // submitted, not approved
  const html = await page.content();
  expect(html).not.toContain('"status":"SUBMITTED"');
});

test('segregation: the instructor cannot reach the approvals inbox; reception has no academic tabs', async ({ page }) => {
  await loginAs(page, 'karim@zoomix.academy');
  expect((await page.goto(`${BASE()}/ar/app/head/approvals`))?.status()).toBe(404);
  await page.context().clearCookies();
  const d = await db();
  const g = await d.group.findFirstOrThrow({ where: { code: 'G-GD1-NC-07' } });
  await loginAs(page, 'reception.nc@zoomix.academy');
  await page.goto(`${BASE()}/ar/app/reception/groups/${g.id}`);
  await expect(page.getByRole('link', { name: 'سجل الدرجات' })).toHaveCount(0);
  expect((await page.goto(`${BASE()}/ar/app/reception/groups/${g.id}/grades`))?.status()).toBe(404);
});

test('@mobile Phase-3 screens at 360px have no horizontal scroll', async ({ page }) => {
  const d = await db();
  const g = await d.group.findFirstOrThrow({ where: { code: 'G-GD1-NC-07' } });
  await loginAs(page, 'mariam@student.zoomix.academy');
  for (const p of ['/ar/app/student/courses', `/ar/app/student/courses/${g.id}`, '/ar/app/student/assignments', '/ar/app/student/grades', '/ar/app/student/final-project', '/ar/app/student/messages']) {
    await page.goto(`${BASE()}${p}`);
    expect(await noHorizontalScroll(page), p).toBe(true);
  }
  await page.context().clearCookies();
  await loginAs(page, 'karim@zoomix.academy');
  for (const tab of ['content', 'assignments', 'exams', 'grades', 'final']) {
    await page.goto(`${BASE()}/ar/app/instructor/groups/${g.id}/${tab}`);
    expect(await noHorizontalScroll(page), tab).toBe(true);
  }
  await page.context().clearCookies();
  await loginAs(page, 'head@zoomix.academy');
  await page.goto(`${BASE()}/ar/app/head/approvals`);
  expect(await noHorizontalScroll(page), 'approvals').toBe(true);
});
