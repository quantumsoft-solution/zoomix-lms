/**
 * M18 Settings screens. Step-up (action layer), optimistic concurrency per key (docs/14 §1), audited.
 */
import type { Prisma } from '@prisma/client';
import type { UserCtx } from '../ctx';
import { assertCan } from '../auth/permissions';
import { audit } from '../audit/audit';
import { ConflictError, DomainError } from '../core/errors';
import { invalidateSettings, SETTING_DEFAULTS, type SettingKey } from '../settings';

export const SETTING_SECTIONS: Record<string, SettingKey[]> = {
  general: ['academy.nameAr', 'academy.nameEn', 'academy.timezone', 'academy.currency', 'academy.defaultLocale', 'academy.digits', 'academy.weekStart'],
  branding: ['academy.logoUrl', 'branding.primary600'],
  academic: ['eligibility.minAttendancePercent', 'eligibility.minFinalGradePercent', 'certificate.requireNoDues', 'certificate.showGrade', 'surveys.anonymous'],
  attendance: ['attendance.absenceLimitPercent', 'attendance.absenceWarningRatio', 'attendance.excusedCountsAsPresent', 'attendance.recordWindowBeforeMinutes', 'attendance.recordWindowAfterHours'],
  finance: ['finance.receiptFooterAr', 'finance.receiptFooterEn', 'discount.maxWithoutApprovalPercent'],
  notifications: ['schedule.sessionReminderMinutes'],
  security: ['security.sessionTimeoutMinutes', 'security.lockoutThreshold', 'security.lockoutMinutes', 'security.absoluteTimeoutHours', 'security.require2faRoles'],
  schedule: ['schedule.travelBufferMinutes', 'holidays'],
};

/** Value validation per key type (+ a few ranges). */
function validate(key: SettingKey, value: unknown): unknown {
  const def = SETTING_DEFAULTS[key] as unknown;
  const bad = () => {
    throw new DomainError('validation', { key });
  };
  if (typeof def === 'number') {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 100000) bad();
    if (key === 'attendance.absenceWarningRatio' && (n <= 0 || n > 1)) bad();
    if (key.endsWith('Percent') && n > 100) bad();
    if (key === 'security.sessionTimeoutMinutes' && (n < 5 || n > 240)) bad();
    if (key === 'security.lockoutThreshold' && (n < 3 || n > 20)) bad();
    return n;
  }
  if (typeof def === 'boolean') return value === true || value === 'true';
  if (Array.isArray(def)) {
    if (!Array.isArray(value) || value.length > 200) bad();
    const arr = (value as unknown[]).map(String);
    if (key === 'holidays' && arr.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d))) bad();
    if (key === 'security.require2faRoles' && arr.some((r) => !['ADMIN', 'MANAGER', 'HEAD_INSTRUCTOR', 'INSTRUCTOR', 'RECEPTIONIST', 'STUDENT'].includes(r))) bad();
    return Array.from(new Set(arr));
  }
  const s = String(value ?? '').slice(0, 500);
  if (key === 'branding.primary600' && !/^#[0-9a-f]{6}$/i.test(s)) bad(); // gitleaks:allow (setting key name, not a secret)
  if (key === 'academy.timezone') {
    try {
      new Intl.DateTimeFormat('en', { timeZone: s });
    } catch {
      bad();
    }
  }
  if (key === 'academy.logoUrl' && s && !/^https:\/\//.test(s)) bad();
  return s;
}

export async function readSection(ctx: UserCtx, section: string) {
  assertCan(ctx.user, 'settings', 'view');
  const keys = SETTING_SECTIONS[section];
  if (!keys) throw new DomainError('notFound', {}, 404);
  const rows = await ctx.db.setting.findMany({ where: { academyId: ctx.academyId, key: { in: keys } } });
  return keys.map((k) => {
    const r = rows.find((x) => x.key === k);
    return { key: k, value: (r?.value ?? SETTING_DEFAULTS[k]) as unknown, version: r?.version ?? 0 };
  });
}

export async function saveSection(ctx: UserCtx, input: { section: string; values: { key: string; value: unknown; version: number }[] }) {
  assertCan(ctx.user, 'settings', 'update');
  const keys = SETTING_SECTIONS[input.section];
  if (!keys) throw new DomainError('notFound', {}, 404);
  return ctx.tx(async (tx) => {
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    for (const v of input.values) {
      if (!keys.includes(v.key as SettingKey)) throw new DomainError('validation', { key: v.key });
      const key = v.key as SettingKey;
      const value = validate(key, v.value) as Prisma.InputJsonValue;
      const cur = await tx.setting.findFirst({ where: { key } });
      if ((cur?.version ?? 0) !== v.version) throw new ConflictError({ key, value: cur?.value, version: cur?.version });
      if (JSON.stringify(cur?.value ?? SETTING_DEFAULTS[key]) === JSON.stringify(value)) continue;
      if (cur) {
        const r = await tx.setting.updateMany({ where: { key, version: v.version }, data: { value, version: { increment: 1 } } });
        if (r.count !== 1) throw new ConflictError();
      } else {
        await tx.setting.create({ data: { key, value, version: 1 } });
      }
      before[key] = cur?.value ?? SETTING_DEFAULTS[key];
      after[key] = value;
    }
    invalidateSettings(ctx.academyId);
    if (Object.keys(after).length) await audit(tx, { actor: ctx.user, module: 'settings', action: `settings.${input.section}`, entityType: 'Setting', entityId: input.section, before, after, meta: ctx.meta });
    return { changed: Object.keys(after).length };
  });
}
