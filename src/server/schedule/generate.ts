/**
 * Session generation from a weekly pattern (M5). Pure: no DB. Dates are academy-local (tz), output in UTC.
 * Holidays (academy-local YYYY-MM-DD) are skipped; generation continues until `count` sessions exist.
 */
import { zonedTimeToUtc } from '@/lib/format';

export interface PatternSlot {
  weekday: number; // 0=Sun … 6=Sat (academy-local)
  startTime: string; // "18:00"
  endTime: string; // "20:00"
}

export interface GeneratedSession {
  index: number; // 1-based
  date: string; // academy-local YYYY-MM-DD
  startAt: Date;
  endAt: Date;
}

const pad = (n: number) => String(n).padStart(2, '0');
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validatePattern(pattern: PatternSlot[]): string | null {
  if (!pattern.length) return 'emptyPattern';
  for (const p of pattern) {
    if (!Number.isInteger(p.weekday) || p.weekday < 0 || p.weekday > 6) return 'badWeekday';
    if (!HHMM.test(p.startTime) || !HHMM.test(p.endTime) || p.endTime <= p.startTime) return 'badTime';
  }
  const days = pattern.map((p) => p.weekday);
  if (new Set(days).size !== days.length) return 'duplicateWeekday';
  return null;
}

export function generateSessions(opts: { startDate: string; pattern: PatternSlot[]; count: number; holidays?: string[]; tz?: string; maxDays?: number }): GeneratedSession[] {
  const err = validatePattern(opts.pattern);
  if (err) throw new Error(err);
  const holidays = new Set(opts.holidays ?? []);
  const byDay = new Map(opts.pattern.map((p) => [p.weekday, p]));
  const [y, m, d] = opts.startDate.split('-').map(Number);
  const cursor = new Date(Date.UTC(y, m - 1, d));
  const out: GeneratedSession[] = [];
  const maxDays = opts.maxDays ?? 3 * 366;
  for (let i = 0; i < maxDays && out.length < opts.count; i++) {
    const wd = cursor.getUTCDay(); // calendar weekday of the local date
    const date = `${cursor.getUTCFullYear()}-${pad(cursor.getUTCMonth() + 1)}-${pad(cursor.getUTCDate())}`;
    const slot = byDay.get(wd);
    if (slot && !holidays.has(date)) {
      const [yy, mm, dd] = [cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, cursor.getUTCDate()];
      out.push({
        index: out.length + 1,
        date,
        startAt: zonedTimeToUtc(yy, mm, dd, slot.startTime, opts.tz),
        endAt: zonedTimeToUtc(yy, mm, dd, slot.endTime, opts.tz),
      });
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}
