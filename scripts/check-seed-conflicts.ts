/** Dev check: run the conflict engine over every seeded session of an academy (should be zero BLOCKs). */
import fs from 'node:fs';
for (const line of fs.readFileSync('.env', 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)="?(.*?)"?$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
}
async function main() {
  const { rootPrisma, tenantDb } = await import('../src/server/db/prisma');
  const { detectConflicts } = await import('../src/server/schedule/conflicts');
  const { travelFn } = await import('../src/server/schedule/load');
  const a = await rootPrisma.academy.findUniqueOrThrow({ where: { slug: process.argv[2] ?? 'zoomix' } });
  const db = tenantDb(a.id);
  const sessions = await db.session.findMany({ where: { status: { in: ['SCHEDULED', 'HELD', 'MAKEUP'] } }, include: { group: true }, take: 10000 });
  const slots = sessions.map((s) => ({ id: s.id, groupId: s.groupId, startAt: s.startAt, endAt: s.endAt, instructorId: s.instructorId, roomId: s.roomId, branchId: s.group.branchId, mode: s.group.deliveryMode }));
  const c = detectConflicts({ candidates: slots, existing: [], travelMinutes: await travelFn(db, a.id) }).filter((x) => x.severity === 'BLOCK');
  console.log(`${sessions.length} sessions checked, ${c.length} blocking conflicts`);
  for (const x of c.slice(0, 10)) console.log(x.type, x.slotId, x.conflictingId);
  await rootPrisma.$disconnect();
  process.exit(c.length ? 1 : 0);
}
main();
