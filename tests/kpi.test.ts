import { describe, expect, it } from 'vitest';
import * as K from '@/server/services/kpi-calc';
import { evaluateEligibility } from '@/server/services/certificates';
import { aggregate, validateAnswers } from '@/server/services/surveys';
import { clampAudience, matches } from '@/server/services/announcements';
import { purgeOrder } from '@/server/platform/tenant-data';
import { buildZip } from '@/server/storage/zip';
import { inflateRawSync } from 'node:zlib';

const t0 = new Date('2026-10-01T15:00:00Z');
const at = (min: number) => new Date(t0.getTime() + min * 60_000);

describe('KPI indicators (docs/09 §2) — fixtures', () => {
  it('punctuality: on-time HELD ÷ due; instructor-cancelled counts as not held; academy-cancelled excluded', () => {
    const r = K.punctuality([
      { id: 'a', status: 'HELD', startAt: t0, actualStartAt: at(5), cancelledByInstructor: false }, // on time
      { id: 'b', status: 'HELD', startAt: t0, actualStartAt: at(11), cancelledByInstructor: false }, // late
      { id: 'c', status: 'CANCELLED', startAt: t0, actualStartAt: null, cancelledByInstructor: true }, // counts, not held
      { id: 'd', status: 'CANCELLED', startAt: t0, actualStartAt: null, cancelledByInstructor: false }, // excluded
      { id: 'e', status: 'SCHEDULED', startAt: t0, actualStartAt: null, cancelledByInstructor: false }, // future
    ])!;
    expect(r.raw).toBeCloseTo(1 / 3);
    expect(r.normalized).toBe(33.33);
    expect(r.sources).toEqual(['a', 'b', 'c']);
    expect(K.punctuality([])).toBeNull();
  });
  it('attendance: average of group rates, ignoring groups with no marks', () => {
    expect(K.attendance([{ groupId: 'g1', rate: 0.9 }, { groupId: 'g2', rate: 0.7 }, { groupId: 'g3', rate: null }])!.normalized).toBe(80);
    expect(K.attendance([{ groupId: 'g', rate: null }])).toBeNull();
  });
  it('results: 0.5 × pass rate + 0.5 × avg grade', () => {
    const r = K.results([{ enrollmentId: '1', finalPercent: 80, passMark: 60 }, { enrollmentId: '2', finalPercent: 50, passMark: 60 }, { enrollmentId: '3', finalPercent: null, passMark: 60 }])!;
    expect(r.raw).toBeCloseTo(0.5 * 0.5 + 0.5 * 0.65);
    expect(r.normalized).toBe(57.5);
  });
  it('final project completion', () => {
    expect(K.finalProject([{ enrollmentId: '1', approvedPassed: true }, { enrollmentId: '2', approvedPassed: false }, { enrollmentId: '3', approvedPassed: true }, { enrollmentId: '4', approvedPassed: true }])!.normalized).toBe(75);
    expect(K.finalProject([])).toBeNull();
  });
  it('grading turnaround: 100 at ≤ target, linear to 0 at 3× target', () => {
    const mk = (h: number) => [{ id: 'x', startAt: t0, gradedAt: new Date(t0.getTime() + h * 3600_000) }];
    expect(K.gradingTurnaround(mk(48))!.normalized).toBe(100);
    expect(K.gradingTurnaround(mk(72))!.normalized).toBe(100);
    expect(K.gradingTurnaround(mk(144))!.normalized).toBe(50);
    expect(K.gradingTurnaround(mk(216))!.normalized).toBe(0);
    expect(K.gradingTurnaround(mk(500))!.normalized).toBe(0);
    expect(K.gradingTurnaround(mk(48), 24)!.normalized).toBe(50);
  });
  it('feedback: (avg−1)/4 × 100 and excluded below 3 responses', () => {
    expect(K.feedback([{ id: '1', avgRating: 5 }, { id: '2', avgRating: 4 }])).toBeNull();
    expect(K.feedback([{ id: '1', avgRating: 5 }, { id: '2', avgRating: 4 }, { id: '3', avgRating: 3 }])!.normalized).toBe(75);
  });
  it('content: approved-first-time and on-time (≥ 24h before the session)', () => {
    const sess = new Date('2026-10-10T15:00:00Z');
    const r = K.content([
      { id: '1', status: 'APPROVED', rejectedOnce: false, submittedAt: new Date('2026-10-08T10:00:00Z'), sessionStartAt: sess }, // first-time + on-time
      { id: '2', status: 'APPROVED', rejectedOnce: true, submittedAt: new Date('2026-10-10T10:00:00Z'), sessionStartAt: sess }, // late
      { id: '3', status: 'DRAFT', rejectedOnce: false, submittedAt: new Date('2026-10-01T10:00:00Z'), sessionStartAt: sess }, // not submitted
    ])!;
    expect(r.raw).toBeCloseTo(0.5 * 0.5 + 0.5 * 0.5);
    expect(r.sources).toEqual(['1', '2']);
  });
  it('head review: 4 × 0–25, clamped', () => {
    expect(K.headReview({ preparation: 20, delivery: 25, engagement: 18, management: 30 })!.normalized).toBe(88);
    expect(K.headReview(null)).toBeNull();
  });
});

describe('KPI total, re-scaling, bands, ranks, weights', () => {
  const ind = (n: number): K.IndicatorResult => ({ raw: n / 100, normalized: n, sources: [] });
  it('missing indicators are excluded and the remaining weights re-scaled', () => {
    expect(K.kpiTotal({ punctuality: ind(100), attendance: ind(50) }, { punctuality: 15, attendance: 10, feedback: 20 })).toBe(80);
    expect(K.kpiTotal({ punctuality: ind(90), feedback: null }, K.DEFAULT_WEIGHTS)).toBe(90);
    expect(K.kpiTotal({}, K.DEFAULT_WEIGHTS)).toBeNull();
  });
  it('full default weighting', () => {
    const all = Object.fromEntries(K.INDICATORS.map((k) => [k, ind(80)]));
    expect(K.kpiTotal(all, K.DEFAULT_WEIGHTS)).toBe(80);
  });
  it('bands (≥85 / 70–84 / 55–69 / <55)', () => {
    expect([90, 85, 84.99, 70, 69, 55, 54.9].map((x) => K.band(x))).toEqual(['excellent', 'excellent', 'good', 'good', 'improve', 'improve', 'risk']);
    expect(K.band(null)).toBeNull();
  });
  it('dense ranks within a peer group', () => {
    expect(K.rankWithin([{ total: 70 }, { total: 90 }, { total: 70 }, { total: null }]).map((r) => r.rank)).toEqual([2, 1, 2, null]);
  });
  it('weights must be integers that sum to 100 with known, unique keys', () => {
    expect(K.validateWeights(Object.entries(K.DEFAULT_WEIGHTS).map(([key, weight]) => ({ key, weight })))).toBe(true);
    expect(K.validateWeights([{ key: 'punctuality', weight: 99 }])).toBe(false);
    expect(K.validateWeights([{ key: 'punctuality', weight: 50 }, { key: 'punctuality', weight: 50 }])).toBe(false);
    expect(K.validateWeights([{ key: 'nope', weight: 100 }])).toBe(false);
    expect(K.validateWeights([{ key: 'punctuality', weight: 50.5 }, { key: 'feedback', weight: 49.5 }])).toBe(false);
  });
});

describe('certificate eligibility (M13)', () => {
  const base = { enrollmentStatus: 'ACTIVE', attendancePercent: 90, finalGradePercent: 75, finalProject: { approved: true, passed: true }, hasFinalProjectComponent: true, minAttendance: 75, minGrade: 60, requireNoDues: false, outstandingDues: 500 };
  it('eligible when every rule passes', () => expect(evaluateEligibility(base)).toEqual({ eligible: true, reasons: [] }));
  it('lists every failing reason', () => {
    expect(evaluateEligibility({ ...base, attendancePercent: 70, finalGradePercent: null, finalProject: { approved: true, passed: false }, enrollmentStatus: 'WITHDRAWN' }).reasons).toEqual(['enrollment', 'attendance', 'grade', 'finalProject']);
    expect(evaluateEligibility({ ...base, requireNoDues: true }).reasons).toEqual(['dues']);
    expect(evaluateEligibility({ ...base, finalProject: null, hasFinalProjectComponent: false }).eligible).toBe(true);
  });
});

describe('surveys (M17)', () => {
  const qs = [{ id: 'q1', type: 'RATING' as const, textAr: '', textEn: '' }, { id: 'q2', type: 'RATING' as const, textAr: '', textEn: '' }, { id: 'c', type: 'COMMENT' as const, textAr: '', textEn: '' }];
  it('validates ratings 1–5 (integers) and trims comments', () => {
    expect(validateAnswers(qs, { q1: 5, q2: 3, c: '  great ' })).toEqual({ q1: 5, q2: 3, c: 'great' });
    expect(validateAnswers(qs, { q1: 6, q2: 3 })).toBeNull();
    expect(validateAnswers(qs, { q1: 4.5, q2: 3 })).toBeNull();
    expect(validateAnswers(qs, { q1: 4 })).toBeNull();
  });
  it('aggregates are hidden below 3 responses and never carry identities', () => {
    expect(aggregate(qs, [{ q1: 5, q2: 5 }, { q1: 4, q2: 4 }])).toEqual({ count: 2, hidden: true });
    const r = aggregate(qs, [{ q1: 5, q2: 4, c: 'b' }, { q1: 4, q2: 4, c: 'a' }, { q1: 3, q2: 2 }]);
    expect(r).toMatchObject({ count: 3, hidden: false, overall: 3.67 });
    if (!r.hidden) expect(r.perQuestion[2]).toEqual({ id: 'c', type: 'COMMENT', comments: ['a', 'b'] });
  });
});

describe('announcement audiences (M14)', () => {
  const rec = { role: 'STUDENT' as const, branchIds: ['nc'], groupIds: ['g1'], programIds: ['gd'] };
  it('matches on every non-empty dimension', () => {
    expect(matches({}, rec)).toBe(true);
    expect(matches({ roles: ['STUDENT'], branchIds: ['nc'] }, rec)).toBe(true);
    expect(matches({ roles: ['INSTRUCTOR'] }, rec)).toBe(false);
    expect(matches({ groupIds: ['g2'] }, rec)).toBe(false);
  });
  it('clamps to the author scope', () => {
    expect(clampAudience({ role: 'HEAD_INSTRUCTOR', branchId: null }, {}, [])).toEqual({ roles: ['INSTRUCTOR'] });
    expect(() => clampAudience({ role: 'HEAD_INSTRUCTOR', branchId: null }, { roles: ['STUDENT'] }, [])).toThrow();
    expect(clampAudience({ role: 'INSTRUCTOR', branchId: null }, { groupIds: ['g1'] }, ['g1'])).toEqual({ roles: ['STUDENT'], groupIds: ['g1'] });
    expect(() => clampAudience({ role: 'INSTRUCTOR', branchId: null }, { groupIds: ['g9'] }, ['g1'])).toThrow();
    expect(() => clampAudience({ role: 'INSTRUCTOR', branchId: null }, {}, ['g1'])).toThrow();
    expect(clampAudience({ role: 'RECEPTIONIST', branchId: 'nc' }, {}, [])).toEqual({ roles: ['STUDENT'], branchIds: ['nc'] });
    expect(() => clampAudience({ role: 'RECEPTIONIST', branchId: 'nc' }, { branchIds: ['he'] }, [])).toThrow();
    expect(() => clampAudience({ role: 'STUDENT', branchId: null }, {}, [])).toThrow();
  });
});

describe('tenant purge order & zip', () => {
  it('deletes children before parents (NOT NULL FKs), nullable edges are broken first', () => {
    const order = purgeOrder(['Group', 'Session', 'Attendance', 'Enrollment'], [
      { child: 'Session', parent: 'Group', nullable: 'NO' },
      { child: 'Attendance', parent: 'Session', nullable: 'NO' },
      { child: 'Attendance', parent: 'Enrollment', nullable: 'NO' },
      { child: 'Enrollment', parent: 'Group', nullable: 'NO' },
      { child: 'Session', parent: 'Session', nullable: 'YES' }, // makeupOf — self, nulled first
    ]);
    expect(order.indexOf('Attendance')).toBeLessThan(order.indexOf('Session'));
    expect(order.indexOf('Attendance')).toBeLessThan(order.indexOf('Enrollment'));
    expect(order.indexOf('Session')).toBeLessThan(order.indexOf('Group'));
    expect(order.indexOf('Enrollment')).toBeLessThan(order.indexOf('Group'));
  });
  it('a hard FK cycle is reported, not silently skipped', () => {
    expect(() => purgeOrder(['A', 'B'], [{ child: 'A', parent: 'B', nullable: 'NO' }, { child: 'B', parent: 'A', nullable: 'NO' }])).toThrow(/cycle/);
  });
  it('zip: valid signatures and round-trippable entries', () => {
    const z = buildZip([{ name: 'data/a.json', data: Buffer.from('[{"x":1}]') }, { name: 'ملف.txt', data: Buffer.from('سلام') }]);
    expect(z.readUInt32LE(0)).toBe(0x04034b50);
    expect(z.readUInt32LE(z.length - 22)).toBe(0x06054b50);
    expect(z.readUInt16LE(z.length - 22 + 10)).toBe(2);
    const nameLen = z.readUInt16LE(26);
    const compSize = z.readUInt32LE(18);
    expect(inflateRawSync(z.subarray(30 + nameLen, 30 + nameLen + compSize)).toString()).toBe('[{"x":1}]');
  });
});
