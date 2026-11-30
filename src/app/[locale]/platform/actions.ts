'use server';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { cancelWindow, scheduleWindow } from '@/server/platform/maintenance';
import { zonedTimeToUtc } from '@/lib/format';
import { assertPlatformHost, getPlatformSession, setPlatformCookie } from '@/server/platform/guard';
import { completePlatform2fa, platformLogin, platformLogout, PLATFORM_COOKIE, verifyPlatformTotp } from '@/server/platform/auth';
import { createAcademy, inviteFirstAdmin, setAcademyStatus, updatePlan } from '@/server/platform/academies';
import { DomainError } from '@/server/core/errors';
import { endImpersonation, openGrantsOf, startImpersonation } from '@/server/platform/support';
import { requestTenantExport } from '@/server/platform/tenant-data';
import { log } from '@/server/observability/logger';

type R<T = unknown> = { ok: true; data?: T } | { ok: false; error: string };
const loc = z.enum(['ar', 'en']);

async function meta() {
  const h = await headers();
  return { ip: h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '127.0.0.1', userAgent: h.get('user-agent'), requestId: h.get('x-request-id') };
}

export async function platformLoginAction(_: unknown, fd: FormData): Promise<{ error?: string }> {
  await assertPlatformHost();
  const p = z.object({ email: z.email().max(200), password: z.string().min(1).max(200), locale: loc }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: 'invalid' };
  const r = await platformLogin(p.data.email, p.data.password, await meta());
  if (!r.ok) return { error: r.error };
  await setPlatformCookie(r.token);
  redirect(`/${p.data.locale}/platform/two-factor`);
}

export async function platform2faAction(_: unknown, fd: FormData): Promise<{ error?: string }> {
  const p = z.object({ code: z.string().regex(/^\d{6}$/), locale: loc }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: 'invalid' };
  const s = await getPlatformSession();
  if (!s) redirect(`/${p.data.locale}/platform/login`);
  const token = await completePlatform2fa(s.sessionId, s.user.id, p.data.code);
  if (!token) return { error: 'invalid' };
  await setPlatformCookie(token);
  redirect(`/${p.data.locale}/platform`);
}

export async function platformLogoutAction(locale: string) {
  await assertPlatformHost();
  await platformLogout((await cookies()).get(PLATFORM_COOKIE)?.value);
  (await cookies()).delete(PLATFORM_COOKIE);
  redirect(`/${loc.parse(locale)}/platform/login`);
}

/** Guard for platform mutations: platform host + 2FA-complete session + inline TOTP step-up when sensitive. */
async function platformMutation<T>(fn: (actor: { id: string }, m: Awaited<ReturnType<typeof meta>>) => Promise<T>, confirmCode?: string): Promise<R<T>> {
  try {
    const s = await getPlatformSession();
    if (!s || s.twoFactorPending) return { ok: false, error: 'unauthenticated' };
    if (confirmCode !== undefined && !(await verifyPlatformTotp(s.user.id, confirmCode))) return { ok: false, error: 'stepUpRequired' };
    return { ok: true, data: await fn({ id: s.user.id }, await meta()) };
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, error: e.code };
    if ((e as { code?: string }).code === 'P2002') return { ok: false, error: 'duplicate' };
    log.error('platform.action_failed', { err: e instanceof Error ? e.message : String(e) });
    return { ok: false, error: 'server' };
  }
}

const planSchema = z.object({ plan: z.string().trim().min(2).max(30), maxStudents: z.coerce.number().int().min(1).max(1_000_000), maxBranches: z.coerce.number().int().min(1).max(1000), storageQuotaMb: z.coerce.number().int().min(100).max(10_000_000) });

export async function createAcademyAction(raw: unknown) {
  // eslint-disable-next-line security/detect-unsafe-regex -- linear: no nested quantifiers, bounded input (reviewed Phase 6)
  const p = planSchema.extend({ slug: z.string().trim().toLowerCase().regex(/^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/), nameAr: z.string().trim().min(2).max(120), nameEn: z.string().trim().min(2).max(120) }).safeParse(raw);
  if (!p.success) return { ok: false, error: 'validation' } as R;
  return platformMutation(async (actor, m) => ({ id: (await createAcademy(actor, p.data, m)).id }));
}

export async function updatePlanAction(raw: unknown) {
  const p = planSchema.extend({ academyId: z.string().max(40) }).safeParse(raw);
  if (!p.success) return { ok: false, error: 'validation' } as R;
  const { academyId, ...plan } = p.data;
  return platformMutation((actor, m) => updatePlan(actor, academyId, plan, m));
}

export async function setStatusAction(raw: unknown) {
  const p = z.object({ academyId: z.string().max(40), to: z.enum(['ACTIVE', 'SUSPENDED', 'PENDING_DELETION']), reason: z.string().trim().min(3).max(500), code: z.string().regex(/^\d{6}$/) }).safeParse(raw);
  if (!p.success) return { ok: false, error: 'validation' } as R;
  return platformMutation((actor, m) => setAcademyStatus(actor, p.data.academyId, p.data.to, p.data.reason, m), p.data.code);
}

export async function inviteAdminAction(raw: unknown) {
  const p = z.object({ academyId: z.string().max(40), email: z.email().max(200), nameAr: z.string().trim().min(2).max(120), nameEn: z.string().trim().min(2).max(120) }).safeParse(raw);
  if (!p.success) return { ok: false, error: 'validation' } as R;
  const h = await headers();
  const proto = process.env.NODE_ENV === 'production' ? 'https' : 'http';
  const port = (h.get('host') ?? '').split(':')[1];
  const appBase = `${proto}://{slug}.${process.env.PLATFORM_BASE_DOMAIN ?? 'localhost'}${port ? `:${port}` : ''}`;
  return platformMutation((actor, m) => inviteFirstAdmin(actor, p.data.academyId, p.data, appBase, m));
}

/** Academy app origin for a slug: path mode (APP_URL) or subdomain mode. */
async function academyOrigin(slug: string) {
  if (process.env.SINGLE_TENANT_SLUG === slug && process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, '');
  const h = await headers();
  const proto = process.env.NODE_ENV === 'production' ? 'https' : 'http';
  const port = (h.get('host') ?? '').split(':')[1];
  return `${proto}://${slug}.${process.env.PLATFORM_BASE_DOMAIN ?? 'localhost'}${port ? `:${port}` : ''}`;
}

/** Support session (docs/15 §5): TOTP step-up inside startImpersonation; returns the single-use entry URL. */
export async function startSupportAction(raw: unknown) {
  const p = z.object({ academyId: z.string().max(40), targetUserId: z.string().max(40), reason: z.string().trim().min(10).max(500), minutes: z.coerce.number().int().min(5).max(60), code: z.string().regex(/^\d{6}$/), locale: loc }).safeParse(raw);
  if (!p.success) return { ok: false, error: 'validation' } as R;
  return platformMutation(async (actor, m) => {
    const r = await startImpersonation(actor, p.data, m);
    return { url: `${await academyOrigin(r.slug)}/api/support/enter?${new URLSearchParams({ code: r.code, locale: p.data.locale })}`, expiresAt: r.expiresAt.toISOString() };
  });
}

/** Full academy export on request (docs/15 §8): built in tenant context; only the academy's Admins can download. */
export async function requestExportAction(raw: unknown) {
  const p = z.object({ academyId: z.string().max(40), code: z.string().regex(/^\d{6}$/) }).safeParse(raw);
  if (!p.success) return { ok: false, error: 'validation' } as R;
  return platformMutation(async (actor, m) => {
    const job = await requestTenantExport(actor, p.data.academyId, m);
    return { jobId: job.id };
  }, p.data.code);
}

/** End one of the caller's own open support sessions from the console. */
export async function endSupportFromConsoleAction(raw: unknown) {
  const p = z.object({ grantId: z.string().max(40) }).safeParse(raw);
  if (!p.success) return { ok: false, error: 'validation' } as R;
  return platformMutation(async (actor) => {
    const g = (await openGrantsOf(actor.id)).find((x) => x.id === p.data.grantId);
    if (!g) throw new DomainError('notFound', {}, 404);
    await endImpersonation(g.academyId, g.id);
    return true;
  });
}

/* ───────────── maintenance windows (docs/14 §8) ───────────── */
const localDt = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/); // datetime-local, Africa/Cairo wall time
const toUtc = (v: string) => zonedTimeToUtc(Number(v.slice(0, 4)), Number(v.slice(5, 7)), Number(v.slice(8, 10)), v.slice(11, 16), 'Africa/Cairo');

export async function scheduleMaintenanceAction(raw: unknown) {
  const p = z.object({ academyId: z.string().max(40).optional(), startsAt: localDt, endsAt: localDt, messageAr: z.string().trim().min(3).max(300), messageEn: z.string().trim().min(3).max(300), readOnly: z.boolean() }).safeParse(raw);
  if (!p.success) return { ok: false, error: 'validation' } as R;
  return platformMutation(async (actor, m) => ({ id: (await scheduleWindow(actor, { academyId: p.data.academyId || null, startsAt: toUtc(p.data.startsAt), endsAt: toUtc(p.data.endsAt), messageAr: p.data.messageAr, messageEn: p.data.messageEn, readOnly: p.data.readOnly }, m)).id }));
}

export async function cancelMaintenanceAction(raw: unknown) {
  const p = z.object({ id: z.string().max(40) }).safeParse(raw);
  if (!p.success) return { ok: false, error: 'validation' } as R;
  return platformMutation((actor, m) => cancelWindow(actor, p.data.id, m));
}
