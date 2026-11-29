import { z } from 'zod';
import { optionalUrl } from './common';

export const branchSchema = z.object({
  id: z.string().max(40).optional(),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,6}$/, 'code'),
  nameAr: z.string().trim().min(2).max(80),
  nameEn: z.string().trim().min(2).max(80),
  address: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(20).optional(),
  mapUrl: optionalUrl,
  isOnline: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

export const roomSchema = z.object({
  id: z.string().max(40).optional(),
  branchId: z.string().max(40),
  name: z.string().trim().min(1).max(60),
  nameEn: z.string().trim().max(60).optional(),
  capacity: z.coerce.number().int().min(1, 'capacityPositive').max(500),
  type: z.enum(['CLASSROOM', 'LAB', 'STUDIO']),
  equipment: z.array(z.string().trim().max(30)).max(20).default([]),
  isActive: z.boolean().default(true),
});

export const travelSchema = z.object({ fromBranchId: z.string().max(40), toBranchId: z.string().max(40), minutes: z.coerce.number().int().min(0).max(600) });
