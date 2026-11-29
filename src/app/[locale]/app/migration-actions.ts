'use server';
import { z } from 'zod';
import { defineAction } from '@/server/core/action';
import { DomainError } from '@/server/core/errors';
import { confirmMigration, validateMigration } from '@/server/services/data-migration';

const MAX_BYTES = 5 * 1024 * 1024;
const fileSchema = z
  .instanceof(File)
  .refine((f) => f.size > 0 && f.size <= MAX_BYTES, 'size')
  .refine((f) => f.name.toLowerCase().endsWith('.xlsx'), 'type');
const kind = z.enum(['groups', 'balances']);

const validateMigrationActionImpl = defineAction(
  { module: 'groups', action: 'create', input: z.object({ kind, file: fileSchema }) },
  async (ctx, input) => {
    const buf = await input.file.arrayBuffer();
    const b = new Uint8Array(buf.slice(0, 4)); // xlsx = ZIP magic bytes (docs/12 §3)
    if (!(b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04)) throw new DomainError('invalidFile');
    return validateMigration(ctx, input.kind, buf);
  },
);

const confirmMigrationActionImpl = defineAction(
  { module: 'groups', action: 'create', input: z.object({ kind, jobId: z.string().max(40) }) },
  async (ctx, input) => confirmMigration(ctx, input.kind, input.jobId),
);

export async function validateMigrationAction(input: Parameters<typeof validateMigrationActionImpl>[0]) {
  return validateMigrationActionImpl(input);
}
export async function confirmMigrationAction(input: Parameters<typeof confirmMigrationActionImpl>[0]) {
  return confirmMigrationActionImpl(input);
}
