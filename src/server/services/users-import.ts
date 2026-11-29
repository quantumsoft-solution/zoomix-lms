/**
 * Bulk user import (M1): upload → validate ALL rows (no writes) → user confirms → background job imports the
 * valid rows. Students & instructors. Each row has its own idempotency key, so job retries never duplicate.
 */
import { z } from 'zod';
import type { UserCtx } from '../ctx';
import { makeCtx } from '../ctx';
import { tenantDb } from '../db/prisma';
import { assertCan } from '../auth/permissions';
import { DomainError } from '../core/errors';
import { readSheet, buildWorkbook } from '../excel/sheet';
import { createUserSchema, type CreateUserInput } from '@/lib/validators/users';
import { createUser } from './users';
import { handlers, tracked } from '../jobs/handlers';
import { startTrackedJob } from '../jobs/enqueue';
import { hmac } from '../security/crypto';
import type { SessionUser } from '../auth/permissions';

export const IMPORT_COLUMNS = ['role', 'nameAr', 'nameEn', 'email', 'phone', 'branchCode', 'birthDate', 'gender', 'nationalId', 'guardianName', 'guardianPhone', 'source'] as const;

export interface ImportError {
  row: number;
  field: string;
  code: string;
}

export async function importTemplate() {
  return buildWorkbook([
    {
      name: 'users',
      columns: IMPORT_COLUMNS.map((k) => ({ header: k, key: k })),
      rows: [
        { role: 'STUDENT', nameAr: 'مريم حسن', nameEn: 'Mariam Hassan', email: 'mariam@example.com', phone: '01012345678', branchCode: 'NC', birthDate: '2004-05-01', gender: 'F', source: 'walk-in' },
        { role: 'INSTRUCTOR', nameAr: 'كريم فؤاد', nameEn: 'Karim Fouad', email: 'karim@example.com', phone: '01112345678', branchCode: 'NC' },
      ],
    },
  ]);
}

/** Validate every row against the same schema as the form + duplicates in file + existing users. */
export async function validateImport(ctx: UserCtx, file: ArrayBuffer) {
  assertCan(ctx.user, 'users', 'create');
  if (ctx.user.role !== 'ADMIN') throw new DomainError('forbidden', {}, 403);
  const rows = await readSheet(file);
  const branches = await ctx.db.branch.findMany({ where: { academyId: ctx.academyId }, select: { id: true, code: true }, take: 500 });
  const branchByCode = new Map(branches.map((b) => [b.code.toUpperCase(), b.id]));
  const errors: ImportError[] = [];
  const valid: { row: number; input: CreateUserInput }[] = [];
  const seen = { email: new Map<string, number>(), phone: new Map<string, number>(), nid: new Map<string, number>() };

  for (const r of rows) {
    const v = r.values;
    if (v.role && !['STUDENT', 'INSTRUCTOR'].includes(v.role.toUpperCase())) {
      errors.push({ row: r.row, field: 'role', code: 'roleNotImportable' });
      continue;
    }
    const branchId = v.branchCode ? branchByCode.get(v.branchCode.toUpperCase()) : undefined;
    if (v.branchCode && !branchId) {
      errors.push({ row: r.row, field: 'branchCode', code: 'unknownBranch' });
      continue;
    }
    const parsed = createUserSchema.safeParse({
      role: (v.role ?? '').toUpperCase(),
      nameAr: v.nameAr ?? '',
      nameEn: v.nameEn ?? '',
      email: v.email || undefined,
      phone: v.phone || undefined,
      branchId,
      branchIds: branchId && (v.role ?? '').toUpperCase() === 'INSTRUCTOR' ? [branchId] : undefined,
      birthDate: v.birthDate || undefined,
      gender: v.gender ? v.gender.toUpperCase() : undefined,
      nationalId: v.nationalId || undefined,
      guardianName: v.guardianName || undefined,
      guardianPhone: v.guardianPhone || undefined,
      source: v.source || undefined,
    });
    if (!parsed.success) {
      for (const i of parsed.error.issues) errors.push({ row: r.row, field: String(i.path[0] ?? '_'), code: i.message || 'invalid' });
      continue;
    }
    const d = parsed.data;
    let dup = false;
    for (const [k, val] of [['email', d.email], ['phone', d.phone], ['nid', d.nationalId]] as const) {
      if (!val) continue;
      const m = seen[k];
      if (m.has(val)) {
        errors.push({ row: r.row, field: k === 'nid' ? 'nationalId' : k, code: 'duplicateInFile' });
        dup = true;
      } else m.set(val, r.row);
    }
    if (!dup && !errors.some((e) => e.row === r.row)) valid.push({ row: r.row, input: d });
  }
  // existing accounts (bounded IN lists)
  const emails = valid.map((x) => x.input.email).filter(Boolean) as string[];
  const phones = valid.map((x) => x.input.phone).filter(Boolean) as string[];
  const nids = valid.map((x) => x.input.nationalId).filter(Boolean).map((n) => hmac(n!, ctx.academyId));
  const [byEmail, byPhone, byNid] = await Promise.all([
    emails.length ? ctx.db.user.findMany({ where: { academyId: ctx.academyId, email: { in: emails } }, select: { email: true }, take: emails.length }) : [],
    phones.length ? ctx.db.user.findMany({ where: { academyId: ctx.academyId, phone: { in: phones } }, select: { phone: true }, take: phones.length }) : [],
    nids.length ? ctx.db.studentProfile.findMany({ where: { academyId: ctx.academyId, nationalIdHash: { in: nids } }, select: { nationalIdHash: true }, take: nids.length }) : [],
  ]);
  const taken = { email: new Set(byEmail.map((x) => x.email)), phone: new Set(byPhone.map((x) => x.phone)), nid: new Set(byNid.map((x) => x.nationalIdHash)) };
  const finalValid = valid.filter((x) => {
    const bad: ImportError[] = [];
    if (x.input.email && taken.email.has(x.input.email)) bad.push({ row: x.row, field: 'email', code: 'alreadyExists' });
    if (x.input.phone && taken.phone.has(x.input.phone)) bad.push({ row: x.row, field: 'phone', code: 'alreadyExists' });
    if (x.input.nationalId && taken.nid.has(hmac(x.input.nationalId, ctx.academyId))) bad.push({ row: x.row, field: 'nationalId', code: 'alreadyExists' });
    errors.push(...bad);
    return bad.length === 0;
  });
  errors.sort((a, b) => a.row - b.row);
  // Persist the validated batch (imports nothing yet — M1 AC). Row data stays server-side.
  const job = await ctx.db.backgroundJob.create({
    data: {
      type: 'users.import',
      status: 'VALIDATED',
      createdById: ctx.user.id,
      input: { rows: finalValid.map((x) => ({ row: x.row, input: { ...x.input, birthDate: x.input.birthDate?.toISOString() } })) } as never,
      result: { total: rows.length, valid: finalValid.length, errors } as never,
    },
  });
  return { jobId: job.id, total: rows.length, valid: finalValid.length, errors };
}

/** Confirm a validated batch → enqueue the import job. */
export async function confirmImport(ctx: UserCtx, jobId: string) {
  assertCan(ctx.user, 'users', 'create');
  const job = await ctx.db.backgroundJob.findFirst({ where: { id: jobId, type: 'users.import', createdById: ctx.user.id, status: 'VALIDATED' } });
  if (!job) throw new DomainError('notFound', {}, 404);
  await ctx.db.backgroundJob.update({ where: { id: jobId }, data: { status: 'QUEUED' } });
  const { enqueue } = await import('../jobs/enqueue');
  await enqueue('users.import', { academyId: ctx.academyId, jobId }, { singletonKey: jobId });
  return { jobId };
}

export { startTrackedJob };

/** Worker: import rows one by one (each idempotent), reporting progress. */
export async function runImportJob(academyId: string, jobId: string, opts: { appUrl: string } = { appUrl: process.env.APP_URL ?? '' }) {
  await tracked(academyId, jobId, async (progress) => {
    const db = tenantDb(academyId);
    const job = await db.backgroundJob.findFirstOrThrow({ where: { id: jobId } });
    const actor = await db.user.findFirstOrThrow({ where: { id: job.createdById! } });
    const su: SessionUser = { id: actor.id, academyId, role: actor.role, branchId: actor.branchId, supervisesAll: actor.supervisesAll, nameAr: '', nameEn: '', locale: actor.locale };
    const ctx = makeCtx(academyId, su, { requestId: `job:${jobId}` });
    const rows = (job.input as { rows: { row: number; input: CreateUserInput & { birthDate?: string } }[] }).rows;
    let created = 0;
    const failed: { row: number; code: string }[] = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      try {
        const input = createUserSchema.parse({ ...r.input, idempotencyKey: `imp${jobId}r${r.row}` });
        await createUser(ctx, input, { appUrl: opts.appUrl, locale: actor.locale });
        created++;
      } catch (e) {
        failed.push({ row: r.row, code: e instanceof DomainError ? e.code : 'failed' });
      }
      if (i % 10 === 0) await progress((i / rows.length) * 100);
    }
    return { ...(job.result as object), created, failed };
  });
}

handlers['users.import'] = async (p) => runImportJob(p.academyId, String(p.jobId));

export const importFileSchema = z.instanceof(ArrayBuffer);
