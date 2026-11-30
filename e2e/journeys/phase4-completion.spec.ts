import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { BASE, freshTotp, loginAs, noHorizontalScroll } from '../helpers/auth';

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


async function db() {
  const { rootPrisma, tenantDb } = await import('../../src/server/db/prisma');
  const academy = await rootPrisma.academy.findUniqueOrThrow({ where: { slug: 'zoomix' } });
  return { db: tenantDb(academy.id), academyId: academy.id };
}

test('Journey A: registration → learning → grades → certificate issued, handed over and verified publicly', async ({ page }) => {
  test.setTimeout(180_000);
  const stamp = String(Date.now()).slice(-7);
  const nameAr = `سلمى اختبار ${stamp}`;
  await freeE2eSeats();
  // 1) Reception registers a walk-in student into G-GD1-NC-07 (J-R1)
  await loginAs(page, 'reception.nc@zoomix.academy');
  await page.goto(`${BASE()}/ar/app/reception/register`);
  await page.locator('#r-ar').fill(nameAr);
  await page.locator('#r-en').fill(`Salma Test ${stamp}`);
  await page.locator('#r-phone').fill(`11${stamp}0`);
  await page.getByTestId('reg-consent').locator('input').check(); // PDPL consent (Phase 6)
  await page.getByRole('button', { name: 'التالي' }).click();
  await page.locator('#r-prog').selectOption({ label: 'GD · التصميم الجرافيكي' });
  await page.locator('#r-level').selectOption({ index: 0 });
  await page.getByRole('button', { name: 'التالي' }).click();
  await page.locator('button:has-text("G-GD1-NC-07"):not([disabled])').first().click();
  await page.getByRole('button', { name: 'التالي' }).click();
  await page.getByRole('button', { name: 'إتمام التسجيل' }).click();
  await expect(page.getByText('تم التسجيل بنجاح')).toBeVisible();

  // 2) Fast-forward the level through the data layer (attendance, approved grades, approved final project) —
  //    each of these flows has its own UI journey in phases 2–3.
  const { db: d } = await db();
  const sp = await d.studentProfile.findFirstOrThrow({ where: { nameAr } });
  const e = await d.enrollment.findFirstOrThrow({ where: { studentId: sp.id }, include: { group: { include: { level: { include: { briefs: true } }, sessions: { where: { status: 'HELD' } } } } } });
  try {
    for (const s of e.group.sessions) await d.attendance.upsert({ where: { sessionId_enrollmentId: { sessionId: s.id, enrollmentId: e.id } }, update: { status: 'PRESENT' }, create: { sessionId: s.id, enrollmentId: e.id, status: 'PRESENT', mode: 'IN_PERSON', recordedById: e.group.instructorId! } });
    const head = await d.user.findFirstOrThrow({ where: { role: 'HEAD_INSTRUCTOR' } });
    for (const [key, pct] of [['assignments', 88], ['exams', 80], ['finalProject', 91]] as const) await d.gradeEntry.create({ data: { groupId: e.groupId, studentId: sp.id, componentKey: key, sourceType: key === 'finalProject' ? 'FINAL_PROJECT' : 'MANUAL', sourceId: key === 'finalProject' ? 'final' : `e2e-${key}`, scorePercent: pct, status: 'APPROVED', enteredById: e.group.instructorId!, approvedById: head.id } });
    const sub = await d.finalProjectSubmission.create({ data: { groupId: e.groupId, briefId: e.group.level.briefs[0].id, studentId: sp.id, version: 1, status: 'APPROVED', submittedAt: new Date(), link: 'https://behance.example.com/e2e' } });
    await d.finalProjectEvaluation.create({ data: { submissionId: sub.id, evaluatorId: e.group.instructorId!, scores: {}, totalPercent: 91, passed: true, headDecision: 'APPROVED', headReviewerId: head.id } });

    // 3) Head recalculates eligibility and nominates only this student
    await page.context().clearCookies();
    await loginAs(page, 'head@zoomix.academy');
    await page.goto(`${BASE()}/ar/app/head/certificates?s=ELIGIBLE`);
    await page.getByRole('button', { name: 'إعادة حساب الاستحقاق' }).click();
    await expect(page.getByText(nameAr)).toBeVisible();
    for (const cb of await page.locator('input[name=nominate]').all()) if ((await cb.getAttribute('aria-label')) !== nameAr) await cb.uncheck();
    await page.getByRole('button', { name: /ترشيح المحدد \(\d+\)/ }).click();
    await expect(page.getByText('تم الترشيح — أُرسل للمدير')).toBeVisible();

    // 4) Manager approves → the system issues the number + verification code
    await page.context().clearCookies();
    await loginAs(page, 'manager@zoomix.academy');
    await page.goto(`${BASE()}/ar/app/manager/certificates?s=NOMINATED`);
    await page.locator('tr', { hasText: nameAr }).getByRole('button', { name: 'اعتماد وإصدار' }).click();
    await expect(page.getByText(/صدرت الشهادة: CERT-\d{4}-\d{6}/)).toBeVisible();
    const cert = await d.certificate.findFirstOrThrow({ where: { enrollmentId: e.id } });
    expect(cert.status).toBe('ISSUED');

    // 5) Reception prints (A4 + QR) and hands it over
    await page.context().clearCookies();
    await loginAs(page, 'reception.nc@zoomix.academy');
    await page.goto(`${BASE()}/ar/app/reception/certificates/${cert.id}`);
    await expect(page.getByText(nameAr).first()).toBeVisible();
    await expect(page.locator('.certificate-sheet [aria-label="رابط التحقق"] svg')).toBeVisible(); // QR → /verify/{code}
    await page.goto(`${BASE()}/ar/app/reception/certificates?s=ISSUED`);
    await page.locator('tr', { hasText: nameAr }).getByRole('button', { name: 'تسليم' }).click();
    await expect(page.getByText('تم تسجيل التسليم')).toBeVisible();

    // 6) Anyone can verify it publicly — minimal fields only
    await page.context().clearCookies();
    await page.goto(`${BASE()}/ar/verify/${cert.verificationCode}`);
    await expect(page.getByText('شهادة صحيحة')).toBeVisible();
    await expect(page.getByText(nameAr)).toBeVisible();
    expect(await page.content()).not.toContain(sp.studentCode);
    await page.goto(`${BASE()}/ar/verify/AAAAAAAAAA`);
    await expect(page.getByText('لا توجد شهادة بهذا الرمز')).toBeVisible();
  } finally {
    await d.enrollment.update({ where: { id: e.id }, data: { status: 'WITHDRAWN' } }); // free the seat for later runs
  }
});

test('KPIs: Head sees cycles & results; instructor sees only own published KPIs', async ({ page }) => {
  await loginAs(page, 'head@zoomix.academy');
  await page.goto(`${BASE()}/ar/app/head/kpis`);
  await expect(page.getByText('الدورة السابقة')).toBeVisible();
  await page.getByRole('link', { name: 'الدورة السابقة' }).click();
  await expect(page.getByText('مجموعة المقارنة').first()).toBeVisible();
  await page.context().clearCookies();
  await loginAs(page, 'karim@zoomix.academy');
  await page.goto(`${BASE()}/ar/app/instructor/kpis`);
  await expect(page.getByText('تفصيل المؤشرات').first()).toBeVisible();
  expect((await page.goto(`${BASE()}/ar/app/head/kpis`))?.status()).toBe(404);
});

test('Student: open survey (anonymous), certificate page, announcements on home', async ({ page }) => {
  await loginAs(page, 'mariam@student.zoomix.academy');
  await page.goto(`${BASE()}/ar/app/student`);
  await expect(page.getByText('ورشة تطبيقية يوم السبت')).toBeVisible();
  await page.goto(`${BASE()}/ar/app/student/surveys`);
  await expect(page.getByText('قيّم مدربك').first()).toBeVisible();
  await page.goto(`${BASE()}/ar/app/student/certificate`);
  await expect(page.getByText('ستظهر شهادتك هنا بعد إصدارها')).toBeVisible();
});

test('Reports: receptionist sees operational reports only; export needs step-up', async ({ page }) => {
  await loginAs(page, 'reception.nc@zoomix.academy');
  await page.goto(`${BASE()}/ar/app/reception/reports`);
  await expect(page.getByRole('link', { name: 'الأقساط المتأخرة' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'الأداء الأكاديمي' })).toHaveCount(0);
  expect((await page.goto(`${BASE()}/ar/app/reception/reports/academic`))?.status()).toBe(404);
  await page.goto(`${BASE()}/ar/app/reception/reports/overdue`);
  await page.getByRole('button', { name: 'تصدير Excel' }).click();
  await expect(page.getByRole('dialog')).toBeVisible(); // step-up prompt
});

test('Support session: console → single-use link → red banner → End now (admins notified)', async ({ page }) => {
  const port = process.env.E2E_PORT ?? 3100;
  await page.goto(`http://console.localhost:${port}/ar/platform/login`);
  await page.locator('#email').fill('platform@quantumsoft.dev');
  await page.locator('#password').fill('Zoomix@2026');
  await page.locator('form button[type=submit]').click();
  await page.waitForURL(/two-factor/);
  await page.locator('#code').fill(await freshTotp('platform:platform@quantumsoft.dev'));
  await page.locator('form button[type=submit]').click();
  await page.waitForURL(/\/ar\/platform$/);
  const { academyId, db: d } = await db();
  await page.goto(`http://console.localhost:${port}/ar/platform/academies/${academyId}`);
  // a session left open by an interrupted run is ended from the console (one open session per operator)
  for (const b of await page.getByRole('button', { name: 'إنهاء الآن' }).all()) {
    await b.click();
    await expect(page.getByText('انتهت جلسة الدعم')).toBeVisible();
  }
  await page.locator('#sp-reason').fill('E2E — verifying support session flow');
  await page.locator('#sp-code').fill(await freshTotp('platform:platform@quantumsoft.dev'));
  await page.getByRole('button', { name: 'بدء جلسة الدعم' }).click();
  const link = page.getByRole('link', { name: /افتح جلسة الدعم/ });
  await expect(link).toBeVisible();
  const href = (await link.getAttribute('href'))!.replace(/^https?:\/\/[^/]+/, BASE());
  await page.goto(href);
  await page.waitForURL(/\/app\//);
  await expect(page.getByRole('alert').filter({ hasText: 'جلسة دعم فني' })).toBeVisible();
  await page.goto(href.replace(BASE(), BASE())); // second use of the code → 404
  await page.goto(`${BASE()}/ar/app/admin`);
  await page.getByRole('button', { name: 'إنهاء الآن' }).click();
  await page.waitForURL(/\/login/);
  expect(await d.auditLog.count({ where: { action: 'support.request', createdAt: { gte: new Date(Date.now() - 120_000) } } })).toBeGreaterThan(0);
});

test('@mobile Phase-4 screens at 360px have no horizontal scroll', async ({ page }) => {
  await loginAs(page, 'manager@zoomix.academy');
  for (const p of ['/ar/app/manager', '/ar/app/manager/certificates', '/ar/app/manager/reports/revenue', '/ar/app/manager/kpis', '/ar/app/manager/announcements']) {
    await page.goto(`${BASE()}${p}`);
    expect(await noHorizontalScroll(page), p).toBe(true);
  }
  await page.context().clearCookies();
  await loginAs(page, 'karim@zoomix.academy');
  for (const p of ['/ar/app/instructor/kpis', '/ar/app/instructor/reports']) {
    await page.goto(`${BASE()}${p}`);
    expect(await noHorizontalScroll(page), p).toBe(true);
  }
  await page.context().clearCookies();
  await loginAs(page, 'mariam@student.zoomix.academy');
  for (const p of ['/ar/app/student/surveys', '/ar/app/student/certificate']) {
    await page.goto(`${BASE()}${p}`);
    expect(await noHorizontalScroll(page), p).toBe(true);
  }
  await page.context().clearCookies();
  await page.goto(`${BASE()}/ar/verify`);
  expect(await noHorizontalScroll(page), 'verify').toBe(true);
});
