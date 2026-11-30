'use server';
import { z } from 'zod';
import { defineAction } from '@/server/core/action';
import { eraseStudent, requestStudentExport } from '@/server/services/privacy';

/** PDPL data-subject requests (docs/12 §4.5): Admin only (checked in the service), step-up, audited. */
const exportStudentDataActionImpl = defineAction(
  { module: 'users', action: 'update', input: z.object({ studentProfileId: z.string().max(40) }), stepUp: true },
  async (ctx, input) => requestStudentExport(ctx, input.studentProfileId),
);

const eraseStudentActionImpl = defineAction(
  { module: 'users', action: 'update', input: z.object({ studentProfileId: z.string().max(40), reason: z.string().trim().min(10).max(500), confirmCode: z.string().trim().max(40) }), stepUp: true },
  async (ctx, input) => eraseStudent(ctx, input),
);

export async function exportStudentDataAction(input: Parameters<typeof exportStudentDataActionImpl>[0]) {
  return exportStudentDataActionImpl(input);
}
export async function eraseStudentAction(input: Parameters<typeof eraseStudentActionImpl>[0]) {
  return eraseStudentActionImpl(input);
}
