import type { Prisma } from '@prisma/client';
import { tenantDb } from '../db/prisma';
import { ensureQueue, getBoss, JOB_DEFAULTS } from './boss';

export interface JobPayload {
  academyId: string;
  jobId?: string;
  [k: string]: unknown;
}

/**
 * Enqueue a tenant job. `singletonKey` makes the enqueue idempotent (docs/14 §2).
 * Returns the pg-boss id (null if a duplicate singleton was suppressed).
 */
export async function enqueue(name: string, payload: JobPayload, opts: { singletonKey?: string; startAfter?: Date } = {}) {
  if (!payload.academyId) throw new Error('enqueue: academyId is required (docs/15 §4.4)');
  await ensureQueue(name);
  const b = await getBoss();
  return b.send(name, payload, { ...JOB_DEFAULTS, singletonKey: opts.singletonKey, startAfter: opts.startAfter });
}

/** Create a user-visible BackgroundJob row and enqueue its worker. */
export async function startTrackedJob(academyId: string, type: string, createdById: string, input: Prisma.InputJsonValue, extra: Record<string, unknown> = {}) {
  const row = await tenantDb(academyId).backgroundJob.create({ data: { type, input, createdById, status: 'QUEUED' } });
  await enqueue(type, { academyId, jobId: row.id, ...extra }, { singletonKey: row.id });
  return row;
}
