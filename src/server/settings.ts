import type { Db } from './db/prisma';

/** Academy settings with defaults (docs/04 §1). Stored as key/value JSON rows. */
export const SETTING_DEFAULTS = {
  'academy.nameAr': 'أكاديمية زوميكس',
  'academy.nameEn': 'ZOOMIX Academy',
  'academy.logoUrl': '' as string,
  'academy.timezone': 'Africa/Cairo',
  'academy.currency': 'EGP',
  'academy.defaultLocale': 'ar',
  'academy.digits': 'latin' as 'latin' | 'arab',
  'academy.weekStart': 6, // Saturday
  'branding.primary600': '#255FD3',
  'attendance.absenceLimitPercent': 25,
  'attendance.absenceWarningRatio': 0.75,
  'attendance.excusedCountsAsPresent': false,
  'attendance.recordWindowBeforeMinutes': 15,
  'attendance.recordWindowAfterHours': 48,
  'schedule.sessionReminderMinutes': 120,
  'schedule.travelBufferMinutes': 45,
  'eligibility.minAttendancePercent': 75,
  'eligibility.minFinalGradePercent': 60,
  'certificate.requireNoDues': false,
  'certificate.showGrade': true,
  'finance.receiptFooterAr': 'المبالغ المدفوعة غير قابلة للاسترداد بعد بدء المستوى.',
  'finance.receiptFooterEn': 'Fees are non-refundable after the level starts.',
  'discount.maxWithoutApprovalPercent': 15,
  'content.maxUploadMb': 200,
  'surveys.anonymous': true,
  'security.sessionTimeoutMinutes': 30,
  'security.lockoutThreshold': 5,
  'security.lockoutMinutes': 15,
  'security.absoluteTimeoutHours': 12,
  'security.require2faRoles': ['ADMIN', 'MANAGER'] as string[], // ADMIN & MANAGER always enforced (docs/12 §2.4)
  holidays: [] as string[], // ISO dates (academy-local)
};

export type SettingKey = keyof typeof SETTING_DEFAULTS;
export type Settings = typeof SETTING_DEFAULTS;

/**
 * Short-lived per-academy cache (docs/13 §4: key always includes academyId). Settings are read on nearly every
 * request; writes go through saveSection → invalidateSettings(). TTL bounds staleness across instances.
 */
const SETTINGS_TTL_MS = 15_000;
const settingsCache = new Map<string, { at: number; value: Settings }>();
export function invalidateSettings(academyId: string) {
  settingsCache.delete(`${academyId}:settings`);
}

/** Per-academy settings (docs/15 §6). `db` must be a tenant client/tx — RLS scopes rows to the academy. */
export async function getSettings(db: Db, academyId?: string): Promise<Settings> {
  if (academyId) {
    const hit = settingsCache.get(`${academyId}:settings`);
    if (hit && Date.now() - hit.at < SETTINGS_TTL_MS) return hit.value;
  }
  const rows = await db.setting.findMany();
  const out: Record<string, unknown> = { ...SETTING_DEFAULTS };
  for (const r of rows) if (r.key in SETTING_DEFAULTS) out[r.key] = r.value;
  if (academyId) {
    if (settingsCache.size > 1000) settingsCache.clear();
    settingsCache.set(`${academyId}:settings`, { at: Date.now(), value: out as Settings });
  }
  return out as Settings;
}

export async function getSetting<K extends SettingKey>(db: Db, academyId: string, key: K): Promise<Settings[K]> {
  const row = await db.setting.findUnique({ where: { academyId_key: { academyId, key } } });
  return (row?.value ?? SETTING_DEFAULTS[key]) as Settings[K];
}
