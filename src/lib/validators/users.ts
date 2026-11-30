import { z } from 'zod';
import { isMinor } from '@/lib/privacy';
import { blankToUndefined, optionalId } from './common';

export const ACADEMY_ROLE_VALUES = ['ADMIN', 'MANAGER', 'HEAD_INSTRUCTOR', 'INSTRUCTOR', 'RECEPTIONIST', 'STUDENT'] as const;

/** Egyptian mobile: 01[0125]xxxxxxxx (normalized from +20 / 0020 prefixes). */
export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, '').replace(/^\+20/, '0').replace(/^0020/, '0').replace(/^(1[0125]\d{8})$/, '0$1'))
  .pipe(z.string().regex(/^01[0125]\d{8}$/, 'phone'));

const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(200)
  .optional()
  .transform((v) => (v ? v : undefined))
  .pipe(z.email('email').optional());

export const createUserObject = z.object({
    role: z.enum(ACADEMY_ROLE_VALUES),
    nameAr: z.string().trim().min(2).max(120),
    nameEn: z.string().trim().min(2).max(120),
    email: optionalEmail,
    phone: z.preprocess(blankToUndefined, phoneSchema.optional()),
    branchId: optionalId,
    title: z.string().trim().max(80).optional(),
    // student
    birthDate: z.coerce.date().optional(),
    gender: z.enum(['M', 'F']).optional(),
    nationalId: z.preprocess(blankToUndefined, z.string().trim().regex(/^\d{14}$/, 'nationalId').optional()),
    guardianName: z.string().trim().max(120).optional(),
    guardianPhone: z.preprocess(blankToUndefined, phoneSchema.optional()),
    source: z.string().trim().max(40).optional(),
    consentBy: z.enum(['SELF', 'GUARDIAN']).optional(), // PDPL consent captured at registration
    // instructor
    supervisorId: optionalId,
    specialties: z.array(z.string().max(40)).max(20).optional(),
    branchIds: z.array(z.string().max(40)).max(50).optional(),
    idempotencyKey: z.string().max(80).optional(),
  });

export const createUserSchema = createUserObject
  .refine((v) => v.email || v.phone, { message: 'contactRequired', path: ['email'] })
  .refine((v) => v.role !== 'RECEPTIONIST' || v.branchId, { message: 'branchRequired', path: ['branchId'] })
  .refine((v) => v.role !== 'STUDENT' || v.branchId, { message: 'branchRequired', path: ['branchId'] });

export type CreateUserInput = z.infer<typeof createUserSchema>;

/** Student file inside the registration wizard: home branch is decided server-side (receptionist branch or group branch). */
export const registrationStudentSchema = createUserObject
  .refine((v) => v.email || v.phone, { message: 'contactRequired', path: ['email'] })
  // PDPL (docs/12 §4.5): consent is mandatory for a new student file; a guardian consents for under-18s.
  .refine((v) => v.consentBy, { message: 'consentRequired', path: ['consentBy'] })
  .refine((v) => !isMinor(v.birthDate) || (v.consentBy === 'GUARDIAN' && v.guardianName), { message: 'guardianConsentRequired', path: ['consentBy'] });

export const updateUserSchema = z.object({
  id: z.string().max(40),
  nameAr: z.string().trim().min(2).max(120).optional(),
  nameEn: z.string().trim().min(2).max(120).optional(),
  email: optionalEmail,
  phone: phoneSchema.optional(),
  locale: z.enum(['ar', 'en']).optional(),
});

export const privilegeChangeSchema = z.object({
  id: z.string().max(40),
  role: z.enum(ACADEMY_ROLE_VALUES).optional(),
  branchId: z.string().max(40).nullable().optional(),
  supervisorId: z.string().max(40).nullable().optional(),
  supervisesAll: z.boolean().optional(),
  isActive: z.boolean().optional(),
  reason: z.string().trim().min(3).max(500),
});

export const listUsersSchema = z.object({
  q: z.string().trim().max(100).optional(),
  role: z.enum(ACADEMY_ROLE_VALUES).optional(),
  branchId: z.string().max(40).optional(),
  status: z.enum(['active', 'inactive']).optional(),
  cursor: z.string().max(200).optional(),
  take: z.coerce.number().int().min(1).max(100).default(25),
});
