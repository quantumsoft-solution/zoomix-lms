/**
 * Large seed for performance budgets (docs/13 §6): tops every academy up to SEED_LARGE_STUDENTS (default 5000)
 * students, each enrolled in a running bulk group with sessions, past attendance, a fee plan with 3 installments
 * and a first payment. Runs on top of the normal seed (`SEED_THIRD_ACADEMY=1 pnpm db:seed` first).
 *
 * Safety: refuses to run unless DATABASE_URL points at a database whose name ends with `_perf`.
 * Usage: pnpm db:perf:setup   (creates zoomix_perf, migrates, seeds, runs this file)
 */
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { rootPrisma, tenantTx } from '../src/server/db/prisma';
import { hashPassword } from '../src/server/auth/password';

if (fs.existsSync('.env')) {
  for (const line of fs.readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)="?(.*?)"?$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const dbName = new URL(process.env.DATABASE_URL ?? 'postgresql://x/none').pathname.slice(1);
if (!dbName.endsWith('_perf')) {
  console.error(`refusing: large seed only runs against a *_perf database (got "${dbName}")`);
  process.exit(1);
}

const TARGET = Number(process.env.SEED_LARGE_STUDENTS ?? 5000);
const PER_GROUP = 15;
const CHUNK = 1000;
const DAY = 86400_000;
const id = () => randomUUID().replace(/-/g, '').slice(0, 25);

async function inChunks<T>(academyId: string, rows: T[], write: (tx: never, chunk: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += CHUNK) {
    await tenantTx(academyId, (tx) => write(tx as never, rows.slice(i, i + CHUNK)) as Promise<void>, { timeout: 120_000 });
  }
}

async function topUp(academyId: string, slug: string, pwHash: string) {
  const ctx = await tenantTx(academyId, async (tx) => ({
    students: await tx.studentProfile.count(),
    branches: await tx.branch.findMany({ where: { isActive: true }, select: { id: true, code: true, isOnline: true } }),
    levels: await tx.level.findMany({ select: { id: true, price: true, gradeScheme: true, sessionsCount: true, sessionPlans: { select: { id: true, order: true }, orderBy: { order: 'asc' } } } }),
    instructors: await tx.user.findMany({ where: { role: 'INSTRUCTOR', isActive: true }, select: { id: true } }),
    receptionists: await tx.user.findMany({ where: { role: { in: ['RECEPTIONIST', 'ADMIN'] } }, select: { id: true, branchId: true } }),
    rooms: await tx.room.findMany({ select: { id: true, branchId: true } }),
    seq: await tx.studentCodeSequence.findFirst({ orderBy: { year: 'desc' } }),
  }));
  const need = TARGET - ctx.students;
  if (need <= 0) {
    console.log(`• ${slug}: already ${ctx.students} students`);
    return;
  }
  const year = ctx.seq?.year ?? new Date().getUTCFullYear();
  const start = ctx.seq?.last ?? ctx.students;
  const now = Date.now();
  const fallbackRecorder = ctx.receptionists[0].id;

  const users: Record<string, unknown>[] = [];
  const profiles: Record<string, unknown>[] = [];
  const groups: Record<string, unknown>[] = [];
  const sessions: { id: string; groupId: string; past: boolean; instructorId: string }[] = [];
  const sessionRows: Record<string, unknown>[] = [];
  const enrollments: { id: string; studentId: string; groupId: string; price: number; branchId: string }[] = [];

  const groupCount = Math.ceil(need / PER_GROUP);
  for (let g = 0; g < groupCount; g++) {
    const branch = ctx.branches[g % ctx.branches.length];
    const level = ctx.levels[g % ctx.levels.length];
    const instructorId = ctx.instructors[g % ctx.instructors.length].id;
    const room = branch.isOnline ? undefined : ctx.rooms.filter((r) => r.branchId === branch.id)[g % 3];
    const weeksAgo = 1 + (g % 5);
    const startDate = new Date(now - weeksAgo * 7 * DAY);
    const gid = id();
    groups.push({
      id: gid,
      code: `L-${branch.code}-${String(g + 1).padStart(4, '0')}`,
      levelId: level.id,
      branchId: branch.id,
      deliveryMode: branch.isOnline ? 'ONLINE' : 'IN_PERSON',
      capacity: 18,
      instructorId,
      defaultRoomId: room?.id ?? null,
      defaultMeetingUrl: branch.isOnline ? `https://meet.example.com/l${g}` : null,
      startDate,
      endDate: new Date(startDate.getTime() + level.sessionsCount * 3.5 * DAY),
      schedulePattern: [{ weekday: g % 7, startTime: `${10 + (g % 10)}:00`, endTime: `${12 + (g % 10)}:00` }],
      status: 'RUNNING',
      gradeSchemeSnapshot: level.gradeScheme as never,
    });
    for (let k = 0; k < level.sessionsCount; k++) {
      const startAt = new Date(startDate.getTime() + k * 3.5 * DAY + ((10 + (g % 10)) * 3600_000));
      const sid = id();
      const past = startAt.getTime() < now - 3 * 3600_000;
      sessions.push({ id: sid, groupId: gid, past, instructorId });
      sessionRows.push({
        id: sid,
        groupId: gid,
        sessionPlanId: level.sessionPlans[k]?.id ?? null,
        index: k + 1,
        date: new Date(Date.UTC(startAt.getUTCFullYear(), startAt.getUTCMonth(), startAt.getUTCDate())),
        startAt,
        endAt: new Date(startAt.getTime() + 2 * 3600_000),
        roomId: room?.id ?? null,
        meetingUrl: branch.isOnline ? `https://meet.example.com/l${g}` : null,
        status: past ? 'HELD' : 'SCHEDULED',
        instructorId,
      });
    }
    for (let s = 0; s < PER_GROUP && g * PER_GROUP + s < need; s++) {
      const i = g * PER_GROUP + s;
      const seq = start + i + 1;
      const uid = id();
      users.push({
        id: uid,
        role: 'STUDENT',
        isDemo: true,
        mustChangePassword: false,
        passwordHash: pwHash,
        email: `bulk${seq}@student.${slug}.perf`,
        phone: `019${String(10000000 + seq * 13 + academyId.length).padStart(8, '0')}`,
      });
      const pid = id();
      profiles.push({
        id: pid,
        userId: uid,
        studentCode: `${slug.slice(0, 3).toUpperCase()}-S-${year}-${String(seq).padStart(5, '0')}`,
        nameAr: `طالب ${seq}`,
        nameEn: `Student ${seq}`,
        gender: seq % 2 ? 'M' : 'F',
        source: ['walk-in', 'facebook', 'referral', 'instagram', 'website'][seq % 5],
        homeBranchId: branch.id,
      });
      enrollments.push({ id: id(), studentId: pid, groupId: gid, price: level.price, branchId: branch.id });
    }
  }

  const byGroup = new Map<string, typeof enrollments>();
  for (const e of enrollments) byGroup.set(e.groupId, [...(byGroup.get(e.groupId) ?? []), e]);
  const attendance: Record<string, unknown>[] = [];
  for (const s of sessions) {
    if (!s.past) continue;
    for (const [j, e] of (byGroup.get(s.groupId) ?? []).entries()) {
      const r = (j * 31 + s.id.charCodeAt(3)) % 20;
      attendance.push({ id: id(), sessionId: s.id, enrollmentId: e.id, status: r < 15 ? 'PRESENT' : r < 17 ? 'LATE' : r < 19 ? 'ABSENT' : 'EXCUSED', recordedById: s.instructorId, recordedAt: new Date() });
    }
  }
  const feePlans: Record<string, unknown>[] = [];
  const installments: Record<string, unknown>[] = [];
  const payments: Record<string, unknown>[] = [];
  for (const [i, e] of enrollments.entries()) {
    const fp = id();
    const third = Math.floor(e.price / 3);
    feePlans.push({ id: fp, enrollmentId: e.id, listPrice: e.price, netAmount: e.price, planType: 'INSTALLMENTS', installmentsCount: 3 });
    const recorder = ctx.receptionists.find((r) => r.branchId === e.branchId)?.id ?? fallbackRecorder;
    for (let n = 1; n <= 3; n++) {
      const amount = n === 3 ? e.price - 2 * third : third;
      const dueDate = new Date(now + (n - 2) * 30 * DAY);
      const paid = n === 1 || (n === 2 && i % 4 === 0);
      const iid = id();
      installments.push({ id: iid, feePlanId: fp, number: n, dueDate, amount, paidAmount: paid ? amount : 0, status: paid ? 'PAID' : dueDate.getTime() < now ? 'OVERDUE' : 'PENDING' });
      if (paid) payments.push({ id: id(), feePlanId: fp, installmentId: iid, amount, method: ['CASH', 'WALLET', 'CARD_POS', 'BANK_TRANSFER'][i % 4], paidAt: new Date(Math.min(now, dueDate.getTime()) - (i % 20) * DAY), recordedById: recorder, branchId: e.branchId });
    }
  }

  const t0 = Date.now();
  await inChunks(academyId, users, (tx: never, c) => (tx as { user: { createMany: (a: unknown) => Promise<unknown> } }).user.createMany({ data: c }));
  await inChunks(academyId, profiles, (tx: never, c) => (tx as { studentProfile: { createMany: (a: unknown) => Promise<unknown> } }).studentProfile.createMany({ data: c }));
  await inChunks(academyId, groups, (tx: never, c) => (tx as { group: { createMany: (a: unknown) => Promise<unknown> } }).group.createMany({ data: c }));
  await inChunks(academyId, sessionRows, (tx: never, c) => (tx as { session: { createMany: (a: unknown) => Promise<unknown> } }).session.createMany({ data: c }));
  await inChunks(academyId, enrollments.map(({ id: eid, studentId, groupId }) => ({ id: eid, studentId, groupId })), (tx: never, c) => (tx as { enrollment: { createMany: (a: unknown) => Promise<unknown> } }).enrollment.createMany({ data: c }));
  await inChunks(academyId, attendance, (tx: never, c) => (tx as { attendance: { createMany: (a: unknown) => Promise<unknown> } }).attendance.createMany({ data: c }));
  await inChunks(academyId, feePlans, (tx: never, c) => (tx as { feePlan: { createMany: (a: unknown) => Promise<unknown> } }).feePlan.createMany({ data: c }));
  await inChunks(academyId, installments, (tx: never, c) => (tx as { installment: { createMany: (a: unknown) => Promise<unknown> } }).installment.createMany({ data: c }));
  await inChunks(academyId, payments, (tx: never, c) => (tx as { payment: { createMany: (a: unknown) => Promise<unknown> } }).payment.createMany({ data: c }));
  await tenantTx(academyId, async (tx) => {
    if (ctx.seq) await tx.studentCodeSequence.update({ where: { academyId_year: { academyId, year } }, data: { last: start + need } });
    await tx.dailyStat.deleteMany({}); // force a fresh materialization on first dashboard view
  });
  console.log(`✓ ${slug}: +${users.length} students, +${groups.length} groups, +${sessionRows.length} sessions, +${attendance.length} attendance, +${payments.length} payments (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}

async function main() {
  const pwHash = await hashPassword(process.env.SEED_DEMO_PASSWORD || 'Zoomix@2026');
  const academies = await rootPrisma.academy.findMany({ where: { status: 'ACTIVE' }, select: { id: true, slug: true } });
  if (academies.length < 3) console.warn('! fewer than 3 academies — run `SEED_THIRD_ACADEMY=1 pnpm db:seed` first');
  for (const a of academies) await topUp(a.id, a.slug, pwHash);
}

main()
  .then(() => rootPrisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await rootPrisma.$disconnect();
    process.exit(1);
  });
