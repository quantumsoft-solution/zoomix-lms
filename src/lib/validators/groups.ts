import { z } from 'zod';
import { optionalId, optionalUrl } from './common';

export const patternSlotSchema = z.object({
  weekday: z.coerce.number().int().min(0).max(6),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});

export const groupDraftSchema = z
  .object({
    levelId: z.string().max(40),
    branchId: z.string().max(40),
    deliveryMode: z.enum(['IN_PERSON', 'ONLINE', 'HYBRID']),
    capacity: z.coerce.number().int().min(1).max(500),
    instructorId: optionalId,
    defaultRoomId: optionalId,
    defaultMeetingUrl: optionalUrl,
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    pattern: z.array(patternSlotSchema).min(1).max(7),
    status: z.enum(['PLANNED', 'OPEN']).default('OPEN'),
    idempotencyKey: z.string().max(80).optional(),
  })
  .refine((v) => v.deliveryMode === 'ONLINE' || v.defaultRoomId, { message: 'roomRequired', path: ['defaultRoomId'] });

export type GroupDraft = z.infer<typeof groupDraftSchema>;

export const assignInstructorSchema = z.object({ groupId: z.string().max(40), instructorId: z.string().max(40), reason: z.string().trim().min(3).max(500) });
export const groupTransitionSchema = z.object({ groupId: z.string().max(40), to: z.enum(['OPEN', 'RUNNING', 'COMPLETED', 'CANCELLED']), reason: z.string().trim().max(500).optional() });
