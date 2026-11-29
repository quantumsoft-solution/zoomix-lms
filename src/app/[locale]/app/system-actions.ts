'use server';
import { z } from 'zod';
import { defineAction } from '@/server/core/action';
import { startAuditExport } from '@/server/services/audit-log';
import { saveSection } from '@/server/services/settings-admin';

const auditFilter = z.object({
  actorId: z.string().max(40).optional(),
  module: z.string().max(40).optional(),
  entityType: z.string().max(60).optional(),
  entityId: z.string().max(80).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

/** Data export → step-up (docs/12 AC-7), job (docs/13 §1). */
const exportAuditActionImpl = defineAction({ module: 'audit', action: 'export', input: auditFilter, stepUp: true }, (ctx, f) => startAuditExport(ctx, f));

const saveSettingsActionImpl = defineAction(
  {
    module: 'settings',
    action: 'update',
    stepUp: true,
    input: z.object({ section: z.string().max(30), values: z.array(z.object({ key: z.string().max(60), value: z.unknown(), version: z.number().int().min(0) })).max(30) }),
  },
  (ctx, i) => saveSection(ctx, i),
);

// Next.js requires exported Server Actions to be declared async functions.
export async function exportAuditAction(input: Parameters<typeof exportAuditActionImpl>[0]) {
  return exportAuditActionImpl(input);
}
export async function saveSettingsAction(input: Parameters<typeof saveSettingsActionImpl>[0]) {
  return saveSettingsActionImpl(input);
}
