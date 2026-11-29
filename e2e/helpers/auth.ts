import fs from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { hotp, timeStep } from '../../src/server/security/totp';

export const PASSWORD = 'Zoomix@2026';
export const BASE = (slug = 'zoomix') => `http://${slug}.localhost:${process.env.E2E_PORT ?? 3100}`;

function secretFor(key: string) {
  return (JSON.parse(fs.readFileSync(process.env.E2E_TOTP_FILE ?? '.demo-totp.json', 'utf8')) as Record<string, string>)[key];
}

/**
 * TOTP codes are replay-protected server-side (a time step can be used once per account). Track the last step
 * we used per account and pick the next acceptable one (current or +1), waiting for a new window if needed.
 */
const STEPS_FILE = '.e2e-totp-steps.json'; // shared across workers AND runs (test-results/ is wiped per run)
const readSteps = (): Record<string, number> => {
  try {
    return JSON.parse(fs.readFileSync(STEPS_FILE, 'utf8'));
  } catch {
    return {};
  }
};
export async function freshTotp(key: string): Promise<string> {
  const secret = secretFor(key);
  expect(secret, `demo TOTP secret for ${key}`).toBeTruthy();
  for (;;) {
    const cur = timeStep();
    const steps = readSteps();
    const last = steps[key] ?? -1;
    const step = [cur, cur + 1].find((s) => s > last);
    if (step !== undefined) {
      fs.writeFileSync(STEPS_FILE, JSON.stringify({ ...steps, [key]: step }));
      return hotp(secret, step);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

/** Full login incl. TOTP for roles that require it (demo accounts are pre-enrolled — DECISIONS D29). */
export async function loginAs(page: Page, email: string, opts: { locale?: 'ar' | 'en'; slug?: string } = {}) {
  const locale = opts.locale ?? 'ar';
  const slug = opts.slug ?? 'zoomix';
  await page.goto(`${BASE(slug)}/${locale}/login`);
  await page.locator('#identifier').fill(email);
  await page.locator('#password').fill(PASSWORD);
  await page.locator('form button[type=submit]').click();
  await page.waitForURL(/\/(two-factor|app)/);
  for (let attempt = 0; attempt < 3 && page.url().includes('/two-factor'); attempt++) {
    await page.locator('#code').fill(await freshTotp(`${slug}:${email}`));
    await page.locator('form button[type=submit]').click();
    // a step already used by a previous run is rejected (replay protection) → try the next window
    await Promise.race([page.waitForURL(/\/app\//, { timeout: 10_000 }), page.locator('form [role=alert]').first().waitFor({ timeout: 10_000 })]).catch(() => {});
  }
  await page.waitForURL(/\/app\//);
}

export async function noHorizontalScroll(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth <= 0);
}
