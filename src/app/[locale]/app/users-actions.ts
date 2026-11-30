'use server';
import { z } from 'zod';
import { defineAction } from '@/server/core/action';
import { createUserSchema, privilegeChangeSchema } from '@/lib/validators/users';
import { adminReset2fa, adminResetPassword, changePrivileges, createUser, issueHandoverLink } from '@/server/services/users';
import { confirmImport, validateImport } from '@/server/services/users-import';
import { env } from '@/server/env';

const loc = z.enum(['ar', 'en']).default('ar');

const createUserActionImpl = defineAction(
  { module: 'users', action: 'create', input: createUserSchema.and(z.object({ locale: loc })) },
  async (ctx, input) => createUser(ctx, input, { appUrl: env().APP_URL, locale: input.locale }),
);

/** Privilege change: step-up + reason + audit + session revocation (docs/12 AC-6/AC-7). */
const changePrivilegesActionImpl = defineAction(
  { module: 'users', action: 'update', input: privilegeChangeSchema, stepUp: true },
  async (ctx, input) => changePrivileges(ctx, input),
);

const resetSchema = z.object({ id: z.string().max(40), reason: z.string().trim().min(3).max(500), locale: loc });

const adminResetPasswordActionImpl = defineAction(
  { module: 'users', action: 'update', input: resetSchema, stepUp: true },
  async (ctx, input) => adminResetPassword(ctx, input.id, input.reason, { appUrl: env().APP_URL, locale: input.locale }),
);

const adminReset2faActionImpl = defineAction(
  { module: 'users', action: 'update', input: resetSchema, stepUp: true },
  async (ctx, input) => adminReset2fa(ctx, input.id, input.reason),
);

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const fileSchema = z
  .instanceof(File)
  .refine((f) => f.size > 0 && f.size <= MAX_IMPORT_BYTES, 'size')
  .refine((f) => f.name.toLowerCase().endsWith('.xlsx'), 'type');

const validateImportActionImpl = defineAction(
  { module: 'users', action: 'create', input: z.object({ file: fileSchema }) },
  async (ctx, input) => {
    const buf = await input.file.arrayBuffer();
    // magic bytes: xlsx is a ZIP (PK\x03\x04) — docs/12 §3
    const b = new Uint8Array(buf.slice(0, 4));
    if (!(b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04)) throw new (await import('@/server/core/errors')).DomainError('invalidFile');
    return validateImport(ctx, buf);
  },
);

const confirmImportActionImpl = defineAction(
  { module: 'users', action: 'create', input: z.object({ jobId: z.string().max(40) }) },
  async (ctx, input) => confirmImport(ctx, input.jobId),
);

// Next.js requires exported Server Actions to be declared async functions.
export async function createUserAction(input: Parameters<typeof createUserActionImpl>[0]) {
  return createUserActionImpl(input);
}
export async function changePrivilegesAction(input: Parameters<typeof changePrivilegesActionImpl>[0]) {
  return changePrivilegesActionImpl(input);
}
export async function adminResetPasswordAction(input: Parameters<typeof adminResetPasswordActionImpl>[0]) {
  return adminResetPasswordActionImpl(input);
}
export async function adminReset2faAction(input: Parameters<typeof adminReset2faActionImpl>[0]) {
  return adminReset2faActionImpl(input);
}
export async function validateImportAction(input: Parameters<typeof validateImportActionImpl>[0]) {
  return validateImportActionImpl(input);
}
export async function confirmImportAction(input: Parameters<typeof confirmImportActionImpl>[0]) {
  return confirmImportActionImpl(input);
}

const handoverLinkActionImpl = defineAction(
  { module: 'users', action: 'create', input: z.object({ id: z.string().max(40), locale: loc }), stepUp: true },
  async (ctx, input) => issueHandoverLink(ctx, input.id, { appUrl: env().APP_URL, locale: input.locale }),
);
export async function handoverLinkAction(input: Parameters<typeof handoverLinkActionImpl>[0]) {
  return handoverLinkActionImpl(input);
}
