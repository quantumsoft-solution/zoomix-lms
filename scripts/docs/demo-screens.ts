/**
 * Capture demo screenshots from the LIVE demo (read-only browsing: log in, open pages, log out — no data changes).
 * Secrets are read at runtime from ~/.zoomix-lms-secrets (never from the repo).
 *   tsx scripts/docs/demo-screens.ts <outDir>
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Page } from '@playwright/test';
import { hotp, timeStep } from '../../src/server/security/totp';

const BASE = process.env.DEMO_BASE ?? 'https://quantumsoft.solutions/zoomix-lms';
const CONSOLE = process.env.DEMO_CONSOLE ?? 'https://zoomix-lms-console.vercel.app/zoomix-lms';
const SECRETS = path.join(os.homedir(), '.zoomix-lms-secrets');
const env = Object.fromEntries(fs.readFileSync(path.join(SECRETS, 'prod-demo.env'), 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^"|"$/g, '')]));
const totp: Record<string, string> = JSON.parse(fs.readFileSync(path.join(SECRETS, 'prod-totp.json'), 'utf8'));
const PW = env.DEMO_PW;
const out = process.argv[2] ?? 'screens';
fs.mkdirSync(out, { recursive: true });
const used: Record<string, number> = {};

async function code(key: string) {
  for (;;) {
    const s = timeStep();
    if ((used[key] ?? -1) < s) {
      used[key] = s;
      return hotp(totp[key], s);
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
}

async function login(page: Page, email: string, base = BASE, key = `zoomix:${email}`, pathname = '/ar/login') {
  await page.goto(`${base}${pathname}`);
  await page.locator('#identifier, #email').first().fill(email);
  await page.locator('#password').fill(PW);
  await page.locator('form button[type=submit]').click();
  await page.waitForURL(/two-factor|\/app|\/platform(?!\/login)/, { timeout: 30_000 });
  for (let i = 0; i < 3 && page.url().includes('two-factor'); i++) {
    await page.locator('#code').fill(await code(key));
    await page.locator('form button[type=submit]').click();
    await page.waitForURL(/\/app|\/platform(?!\/two-factor)/, { timeout: 15_000 }).catch(() => {});
  }
}

async function shot(page: Page, name: string, url?: string) {
  if (url) await page.goto(url);
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(out, `${name}.png`) });
  console.log('✓', name);
}

async function main() {
  const browser = await chromium.launch();
  const desk = { viewport: { width: 1366, height: 820 }, deviceScaleFactor: 1.5, locale: 'ar-EG' };
  const run = async (fn: (p: Page) => Promise<void>, opts = desk) => {
    const ctx = await browser.newContext(opts);
    const p = await ctx.newPage();
    try {
      await fn(p);
    } catch (e) {
      console.log('✗', String(e).slice(0, 160));
    }
    await ctx.close();
  };
  await run(async (p) => shot(p, '01-login', `${BASE}/ar/login`));
  await run(async (p) => {
    await login(p, 'admin@zoomix.academy');
    await shot(p, '02-admin-home');
    await shot(p, '03-admin-users', `${BASE}/ar/app/admin/users`);
    await shot(p, '04-admin-migration', `${BASE}/ar/app/admin/migration`);
    await shot(p, '05-admin-settings', `${BASE}/ar/app/admin/settings`);
    // a demo student that never signed in → the "activation link" card (screenshot only, nothing is generated)
    await p.goto(`${BASE}/ar/app/admin/users?role=STUDENT&q=student7`);
    const href = await p.locator('main a[href*="/admin/users/c"]').first().getAttribute('href');
    if (href) await shot(p, '18-handover', href.startsWith('http') ? href : `https://quantumsoft.solutions${href}`);
  });
  await run(async (p) => {
    await login(p, 'manager@zoomix.academy');
    await shot(p, '06-manager-home');
    await shot(p, '07-manager-reports', `${BASE}/ar/app/manager/reports`);
  });
  await run(async (p) => {
    await login(p, 'head@zoomix.academy');
    await shot(p, '08-head-home');
    await shot(p, '09-head-approvals', `${BASE}/ar/app/head/approvals`);
  });
  await run(async (p) => {
    await login(p, 'karim@zoomix.academy');
    await shot(p, '10-instructor-home');
    await shot(p, '11-instructor-groups', `${BASE}/ar/app/instructor/groups`);
  });
  await run(async (p) => {
    await login(p, 'reception.nc@zoomix.academy');
    await shot(p, '12-reception-home');
    await shot(p, '13-reception-register', `${BASE}/ar/app/reception/register`);
    await shot(p, '14-reception-payments', `${BASE}/ar/app/reception/payments`);
  });
  await run(async (p) => {
    await login(p, 'mariam@student.zoomix.academy');
    await shot(p, '15-student-home');
  });
  await run(async (p) => {
    await login(p, 'mariam@student.zoomix.academy');
    await shot(p, '16-student-mobile');
  }, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ar-EG' });
  await run(async (p) => {
    await login(p, 'platform@quantumsoft.dev', CONSOLE, 'platform:platform@quantumsoft.dev', '/ar/platform/login');
    await shot(p, '17-platform-console');
  });
  await browser.close();
}
main();
