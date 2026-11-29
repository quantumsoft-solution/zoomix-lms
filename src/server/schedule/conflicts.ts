/**
 * Conflict engine (M6) — pure and fully unit-tested. Used on any create/update of Session, RoomBooking and
 * group instructor assignment.
 *
 * 1. Instructor overlap (any branch) ............................................. BLOCK
 * 2. Instructor travel: consecutive in-person sessions in different branches need gap ≥ travel minutes .. BLOCK
 *    (online sessions need no travel; in-person right after online is fine)
 * 3. Room double booking ......................................................... BLOCK
 * 4. Room capacity < in-person enrolled count .................................... BLOCK
 * 5. Student overlap (student in two groups with overlapping sessions) ............ WARN
 */
export type Mode = 'IN_PERSON' | 'ONLINE' | 'HYBRID';
export type Severity = 'BLOCK' | 'WARN';
export type ConflictType = 'INSTRUCTOR_OVERLAP' | 'INSTRUCTOR_TRAVEL' | 'ROOM_DOUBLE_BOOKING' | 'ROOM_CAPACITY' | 'STUDENT_OVERLAP';

export interface Slot {
  id: string; // existing session/booking id, or a temp id for candidates
  groupId?: string | null;
  startAt: Date;
  endAt: Date;
  instructorId?: string | null;
  roomId?: string | null;
  branchId?: string | null;
  mode?: Mode; // session delivery; bookings default IN_PERSON
}

export interface Conflict {
  type: ConflictType;
  severity: Severity;
  slotId: string;
  conflictingId: string;
  /** i18n params for the message */
  params: Record<string, string | number>;
}

export interface ConflictInput {
  candidates: Slot[];
  existing: Slot[];
  /** minutes needed to travel between two physical branches */
  travelMinutes: (fromBranchId: string, toBranchId: string) => number;
  /** room capacities and in-person headcount per candidate */
  roomCapacity?: Map<string, number>;
  inPersonCount?: number;
  /** groupId → student ids; for candidates use the candidate's groupId */
  studentsByGroup?: Map<string, Set<string>>;
}

export const overlaps = (a: { startAt: Date; endAt: Date }, b: { startAt: Date; endAt: Date }) =>
  a.startAt.getTime() < b.endAt.getTime() && b.startAt.getTime() < a.endAt.getTime();

const physical = (s: Slot) => (s.mode ?? 'IN_PERSON') !== 'ONLINE';

export function detectConflicts(input: ConflictInput): Conflict[] {
  const out: Conflict[] = [];
  const { candidates, existing } = input;
  const ids = new Set(candidates.map((c) => c.id));
  const others = existing.filter((e) => !ids.has(e.id));

  for (const c of candidates) {
    // pool = other existing + other candidates (candidates may clash among themselves)
    const pool = [...others, ...candidates.filter((x) => x.id !== c.id)];

    if (c.instructorId) {
      for (const o of pool) {
        if (o.instructorId !== c.instructorId) continue;
        if (overlaps(c, o)) {
          out.push({ type: 'INSTRUCTOR_OVERLAP', severity: 'BLOCK', slotId: c.id, conflictingId: o.id, params: {} });
          continue;
        }
        // 2. travel: both physical, different known branches, consecutive with insufficient gap
        if (physical(c) && physical(o) && c.branchId && o.branchId && c.branchId !== o.branchId) {
          const [first, second] = c.startAt < o.startAt ? [c, o] : [o, c];
          const gapMin = (second.startAt.getTime() - first.endAt.getTime()) / 60000;
          const need = input.travelMinutes(first.branchId!, second.branchId!);
          if (gapMin >= 0 && gapMin < need) {
            out.push({ type: 'INSTRUCTOR_TRAVEL', severity: 'BLOCK', slotId: c.id, conflictingId: o.id, params: { gap: Math.round(gapMin), need } });
          }
        }
      }
    }

    if (c.roomId && physical(c)) {
      for (const o of pool) {
        if (o.roomId === c.roomId && physical(o) && overlaps(c, o)) {
          out.push({ type: 'ROOM_DOUBLE_BOOKING', severity: 'BLOCK', slotId: c.id, conflictingId: o.id, params: {} });
        }
      }
      const cap = input.roomCapacity?.get(c.roomId);
      if (cap !== undefined && input.inPersonCount !== undefined && input.inPersonCount > cap) {
        out.push({ type: 'ROOM_CAPACITY', severity: 'BLOCK', slotId: c.id, conflictingId: c.roomId, params: { capacity: cap, count: input.inPersonCount } });
      }
    }

    if (input.studentsByGroup && c.groupId) {
      const mine = input.studentsByGroup.get(c.groupId);
      if (mine?.size) {
        for (const o of pool) {
          if (!o.groupId || o.groupId === c.groupId || !overlaps(c, o)) continue;
          const theirs = input.studentsByGroup.get(o.groupId);
          if (!theirs) continue;
          let shared = 0;
          for (const s of mine) if (theirs.has(s)) shared++;
          if (shared) out.push({ type: 'STUDENT_OVERLAP', severity: 'WARN', slotId: c.id, conflictingId: o.id, params: { students: shared } });
        }
      }
    }
  }
  return out;
}

export const hasBlocking = (cs: Conflict[]) => cs.some((c) => c.severity === 'BLOCK');
