import { describe, expect, it } from 'vitest';
import { detectConflicts, hasBlocking, type Slot } from '@/server/schedule/conflicts';
import { generateSessions, validatePattern } from '@/server/schedule/generate';

const at = (hhmm: string, day = '2026-12-06') => new Date(`${day}T${hhmm}:00Z`);
const slot = (id: string, start: string, end: string, o: Partial<Slot> = {}): Slot => ({ id, startAt: at(start), endAt: at(end), mode: 'IN_PERSON', ...o });
const travel = (a: string, b: string) => (a === b ? 0 : 40);

describe('conflict engine (M6) — all 5 types + edges', () => {
  it('1. instructor overlap (any branch) → BLOCK', () => {
    const r = detectConflicts({ candidates: [slot('c', '16:00', '18:00', { instructorId: 'k', branchId: 'NC' })], existing: [slot('e', '17:00', '19:00', { instructorId: 'k', branchId: 'HE' })], travelMinutes: travel });
    expect(r).toEqual([expect.objectContaining({ type: 'INSTRUCTOR_OVERLAP', severity: 'BLOCK', conflictingId: 'e' })]);
  });

  it('back-to-back same branch = OK', () => {
    const r = detectConflicts({ candidates: [slot('c', '18:00', '20:00', { instructorId: 'k', branchId: 'NC' })], existing: [slot('e', '16:00', '18:00', { instructorId: 'k', branchId: 'NC' })], travelMinutes: travel });
    expect(r).toEqual([]);
  });

  it('2. back-to-back different branch < buffer → BLOCK; ≥ buffer → OK', () => {
    const block = detectConflicts({ candidates: [slot('c', '18:30', '20:30', { instructorId: 'k', branchId: 'HE' })], existing: [slot('e', '16:00', '18:00', { instructorId: 'k', branchId: 'NC' })], travelMinutes: travel });
    expect(block).toEqual([expect.objectContaining({ type: 'INSTRUCTOR_TRAVEL', severity: 'BLOCK', params: { gap: 30, need: 40 } })]);
    const ok = detectConflicts({ candidates: [slot('c', '18:40', '20:40', { instructorId: 'k', branchId: 'HE' })], existing: [slot('e', '16:00', '18:00', { instructorId: 'k', branchId: 'NC' })], travelMinutes: travel });
    expect(ok).toEqual([]);
  });

  it('online needs no travel; in-person right after online is fine', () => {
    const r = detectConflicts({
      candidates: [slot('c', '18:00', '20:00', { instructorId: 'k', branchId: 'HE', mode: 'IN_PERSON' })],
      existing: [slot('e', '16:00', '18:00', { instructorId: 'k', branchId: 'ON', mode: 'ONLINE' })],
      travelMinutes: travel,
    });
    expect(r).toEqual([]);
  });

  it('hybrid counts as physical for travel', () => {
    const r = detectConflicts({ candidates: [slot('c', '18:10', '20:00', { instructorId: 'k', branchId: 'HE', mode: 'HYBRID' })], existing: [slot('e', '16:00', '18:00', { instructorId: 'k', branchId: 'NC' })], travelMinutes: travel });
    expect(r.map((x) => x.type)).toEqual(['INSTRUCTOR_TRAVEL']);
  });

  it('3. room double booking → BLOCK; adjacent is fine; online slot ignores room', () => {
    expect(detectConflicts({ candidates: [slot('c', '17:00', '19:00', { roomId: 'r1' })], existing: [slot('e', '18:00', '20:00', { roomId: 'r1' })], travelMinutes: travel }).map((x) => x.type)).toEqual(['ROOM_DOUBLE_BOOKING']);
    expect(detectConflicts({ candidates: [slot('c', '16:00', '18:00', { roomId: 'r1' })], existing: [slot('e', '18:00', '20:00', { roomId: 'r1' })], travelMinutes: travel })).toEqual([]);
    expect(detectConflicts({ candidates: [slot('c', '17:00', '19:00', { roomId: 'r1', mode: 'ONLINE' })], existing: [slot('e', '18:00', '20:00', { roomId: 'r1' })], travelMinutes: travel })).toEqual([]);
  });

  it('4. room capacity < in-person count → BLOCK; equal → OK', () => {
    const base = { candidates: [slot('c', '16:00', '18:00', { roomId: 'r1' })], existing: [], travelMinutes: travel, roomCapacity: new Map([['r1', 16]]) };
    expect(detectConflicts({ ...base, inPersonCount: 17 }).map((x) => x.type)).toEqual(['ROOM_CAPACITY']);
    expect(detectConflicts({ ...base, inPersonCount: 16 })).toEqual([]);
  });

  it('5. student overlap → WARN (not block)', () => {
    const r = detectConflicts({
      candidates: [slot('c', '16:00', '18:00', { groupId: 'g1' })],
      existing: [slot('e', '17:00', '19:00', { groupId: 'g2' })],
      travelMinutes: travel,
      studentsByGroup: new Map([['g1', new Set(['s1', 's2'])], ['g2', new Set(['s2'])]]),
    });
    expect(r).toEqual([expect.objectContaining({ type: 'STUDENT_OVERLAP', severity: 'WARN', params: { students: 1 } })]);
    expect(hasBlocking(r)).toBe(false);
  });

  it('candidates conflict among themselves (e.g. a generated series)', () => {
    const r = detectConflicts({ candidates: [slot('a', '16:00', '18:00', { roomId: 'r' }), slot('b', '17:00', '19:00', { roomId: 'r' })], existing: [], travelMinutes: travel });
    expect(r.length).toBe(2);
  });
});

describe('session generation (M5)', () => {
  const pattern = [{ weekday: 0, startTime: '18:00', endTime: '20:00' }, { weekday: 2, startTime: '18:00', endTime: '20:00' }]; // Sun & Tue
  it('generates N sessions on pattern days, skipping holidays', () => {
    const s = generateSessions({ startDate: '2026-12-06', pattern, count: 12, holidays: ['2026-12-08'], tz: 'Africa/Cairo' });
    expect(s).toHaveLength(12);
    expect(s[0].date).toBe('2026-12-06'); // Sunday
    expect(s.map((x) => x.date)).not.toContain('2026-12-08');
    expect(s[1].date).toBe('2026-12-13');
    expect(s.map((x) => x.index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });
  it('converts Cairo local time to UTC incl. DST (EEST UTC+3 in summer, EET UTC+2 in winter)', () => {
    const winter = generateSessions({ startDate: '2026-12-06', pattern, count: 1, tz: 'Africa/Cairo' })[0];
    expect(winter.startAt.toISOString()).toBe('2026-12-06T16:00:00.000Z');
    const summer = generateSessions({ startDate: '2026-07-05', pattern, count: 1, tz: 'Africa/Cairo' })[0];
    expect(summer.startAt.toISOString()).toBe('2026-07-05T15:00:00.000Z');
  });
  it('validates patterns', () => {
    expect(validatePattern([])).toBe('emptyPattern');
    expect(validatePattern([{ weekday: 7, startTime: '10:00', endTime: '11:00' }])).toBe('badWeekday');
    expect(validatePattern([{ weekday: 1, startTime: '12:00', endTime: '11:00' }])).toBe('badTime');
    expect(validatePattern([{ weekday: 1, startTime: '10:00', endTime: '11:00' }, { weekday: 1, startTime: '12:00', endTime: '13:00' }])).toBe('duplicateWeekday');
  });
});
