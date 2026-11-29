/**
 * Pure KPI math (docs/09 §2). Every indicator returns null when it has no data in the cycle → excluded and the
 * remaining weights re-scaled. No I/O here: fixtures in tests/kpi.test.ts cover each indicator.
 */

export const INDICATORS = ['punctuality', 'attendance', 'results', 'finalProject', 'gradingTurnaround', 'feedback', 'content', 'headReview'] as const;
export type IndicatorKey = (typeof INDICATORS)[number];

export const DEFAULT_WEIGHTS: Record<IndicatorKey, number> = { punctuality: 15, attendance: 10, results: 15, finalProject: 15, gradingTurnaround: 10, feedback: 20, content: 10, headReview: 5 };

export interface IndicatorResult {
  raw: number;
  normalized: number;
  sources: string[];
}

const pct = (x: number) => Math.round(Math.max(0, Math.min(100, x)) * 100) / 100;

/** Sessions HELD with actualStartAt ≤ startAt + 10 min ÷ sessions due (academy-cancelled excluded; instructor-cancelled = not held). */
export function punctuality(sessions: { id: string; status: string; startAt: Date; actualStartAt: Date | null; cancelledByInstructor: boolean }[], graceMin = 10): IndicatorResult | null {
  const counted = sessions.filter((s) => s.status === 'HELD' || (s.status === 'CANCELLED' && s.cancelledByInstructor));
  if (!counted.length) return null;
  const onTime = counted.filter((s) => s.status === 'HELD' && s.actualStartAt && s.actualStartAt.getTime() <= s.startAt.getTime() + graceMin * 60_000);
  const raw = onTime.length / counted.length;
  return { raw, normalized: pct(raw * 100), sources: counted.map((s) => s.id) };
}

/** Average attendance rate across the instructor's groups (each rate already 0–1). */
export function attendance(groupRates: { groupId: string; rate: number | null }[]): IndicatorResult | null {
  const xs = groupRates.filter((g) => g.rate !== null) as { groupId: string; rate: number }[];
  if (!xs.length) return null;
  const raw = xs.reduce((s, g) => s + g.rate, 0) / xs.length;
  return { raw, normalized: pct(raw * 100), sources: xs.map((g) => g.groupId) };
}

/** 0.5 × pass rate + 0.5 × avg final grade/100 (approved grades only). */
export function results(students: { enrollmentId: string; finalPercent: number | null; passMark: number }[]): IndicatorResult | null {
  const xs = students.filter((s) => s.finalPercent !== null) as { enrollmentId: string; finalPercent: number; passMark: number }[];
  if (!xs.length) return null;
  const passRate = xs.filter((s) => s.finalPercent >= s.passMark).length / xs.length;
  const avg = xs.reduce((s, x) => s + x.finalPercent, 0) / xs.length / 100;
  const raw = 0.5 * passRate + 0.5 * avg;
  return { raw, normalized: pct(raw * 100), sources: xs.map((s) => s.enrollmentId) };
}

/** Students with an APPROVED & passed final project ÷ students enrolled at level end. */
export function finalProject(students: { enrollmentId: string; approvedPassed: boolean }[]): IndicatorResult | null {
  if (!students.length) return null;
  const raw = students.filter((s) => s.approvedPassed).length / students.length;
  return { raw, normalized: pct(raw * 100), sources: students.map((s) => s.enrollmentId) };
}

/** Avg hours to grade: 100 if ≤ target, linear down to 0 at 3× target (D50: clock starts at max(submitted, due)). */
export function gradingTurnaround(items: { id: string; startAt: Date; gradedAt: Date }[], targetHours = 72): IndicatorResult | null {
  if (!items.length) return null;
  const hours = items.map((i) => Math.max(0, (i.gradedAt.getTime() - i.startAt.getTime()) / 3600_000));
  const raw = hours.reduce((s, h) => s + h, 0) / hours.length;
  const normalized = raw <= targetHours ? 100 : raw >= 3 * targetHours ? 0 : 100 * (1 - (raw - targetHours) / (2 * targetHours));
  return { raw: Math.round(raw * 100) / 100, normalized: pct(normalized), sources: items.map((i) => i.id) };
}

/** Avg survey rating 1–5 → (avg−1)/4 × 100; needs ≥ minResponses responses. */
export function feedback(responses: { id: string; avgRating: number }[], minResponses = 3): IndicatorResult | null {
  if (responses.length < minResponses) return null;
  const raw = responses.reduce((s, r) => s + r.avgRating, 0) / responses.length;
  return { raw: Math.round(raw * 100) / 100, normalized: pct(((raw - 1) / 4) * 100), sources: responses.map((r) => r.id) };
}

/** 0.5 × approved-first-time rate + 0.5 × on-time rate (submitted ≥ 24h before the linked session). */
export function content(items: { id: string; status: string; rejectedOnce: boolean; submittedAt: Date; sessionStartAt: Date | null }[]): IndicatorResult | null {
  const submitted = items.filter((i) => ['PENDING', 'APPROVED', 'REJECTED'].includes(i.status));
  if (!submitted.length) return null;
  const firstTime = submitted.filter((i) => i.status === 'APPROVED' && !i.rejectedOnce).length / submitted.length;
  const linked = submitted.filter((i) => i.sessionStartAt);
  const onTime = linked.length ? linked.filter((i) => i.submittedAt.getTime() <= i.sessionStartAt!.getTime() - 24 * 3600_000).length / linked.length : firstTime;
  const raw = 0.5 * firstTime + 0.5 * onTime;
  return { raw, normalized: pct(raw * 100), sources: submitted.map((i) => i.id) };
}

/** Head's structured observation: 4 parts × 0–25. */
export function headReview(parts: { preparation: number; delivery: number; engagement: number; management: number } | null): IndicatorResult | null {
  if (!parts) return null;
  const raw = [parts.preparation, parts.delivery, parts.engagement, parts.management].reduce((s, x) => s + Math.max(0, Math.min(25, x)), 0);
  return { raw, normalized: pct(raw), sources: [] };
}

/** Total = Σ(normalized × weight) / Σ(weights used). Missing indicators are excluded. */
export function kpiTotal(scores: Partial<Record<IndicatorKey, IndicatorResult | null>>, weights: Partial<Record<IndicatorKey, number>>) {
  let sum = 0;
  let used = 0;
  for (const [k, w] of Object.entries(weights) as [IndicatorKey, number][]) {
    const r = scores[k];
    if (!r || !w) continue;
    sum += r.normalized * w;
    used += w;
  }
  return used ? Math.round((sum / used) * 100) / 100 : null;
}

export type Band = 'excellent' | 'good' | 'improve' | 'risk';
export function band(total: number | null): Band | null {
  if (total === null) return null;
  return total >= 85 ? 'excellent' : total >= 70 ? 'good' : total >= 55 ? 'improve' : 'risk';
}

/** Dense ranks (1 = best) within a peer group. */
export function rankWithin<T extends { total: number | null }>(rows: T[]): (T & { rank: number | null })[] {
  const sorted = [...new Set(rows.map((r) => r.total).filter((x): x is number => x !== null))].sort((a, b) => b - a);
  return rows.map((r) => ({ ...r, rank: r.total === null ? null : sorted.indexOf(r.total) + 1 }));
}

export function validateWeights(ws: { key: string; weight: number }[]) {
  if (!ws.length) return false;
  if (ws.some((w) => !(INDICATORS as readonly string[]).includes(w.key) || w.weight < 0 || !Number.isInteger(w.weight))) return false;
  if (new Set(ws.map((w) => w.key)).size !== ws.length) return false;
  return ws.reduce((s, w) => s + w.weight, 0) === 100;
}
