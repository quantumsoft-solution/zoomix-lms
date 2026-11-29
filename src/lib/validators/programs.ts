import { z } from 'zod';

export const GRADE_COMPONENT_TYPES = ['ASSIGNMENTS', 'EXAMS', 'FINAL_PROJECT', 'ATTENDANCE', 'PARTICIPATION'] as const;

export const gradeComponentSchema = z.object({
  key: z.string().trim().regex(/^[a-zA-Z][a-zA-Z0-9]{1,30}$/),
  nameAr: z.string().trim().min(1).max(60),
  nameEn: z.string().trim().min(1).max(60),
  type: z.enum(GRADE_COMPONENT_TYPES),
  weight: z.coerce.number().int().min(0).max(100),
});

/** Weights must total exactly 100 (M3 AC); keys unique. */
export const gradeSchemeSchema = z
  .array(gradeComponentSchema)
  .min(1)
  .max(10)
  .refine((xs) => xs.reduce((s, x) => s + x.weight, 0) === 100, 'weightsMustSum100')
  .refine((xs) => new Set(xs.map((x) => x.key)).size === xs.length, 'duplicateKey');

export const programSchema = z.object({
  id: z.string().max(40).optional(),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,6}$/),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,60}$/),
  nameAr: z.string().trim().min(2).max(120),
  nameEn: z.string().trim().min(2).max(120),
  descriptionAr: z.string().trim().max(2000).optional(),
  descriptionEn: z.string().trim().max(2000).optional(),
  category: z.string().trim().max(40).optional(),
  isActive: z.boolean().default(true),
});

export const LEVEL_COMMERCIAL = ['price', 'defaultCapacity', 'isActive'] as const;
export const LEVEL_ACADEMIC = ['nameAr', 'nameEn', 'durationWeeks', 'sessionsCount', 'minAttendancePercent', 'minFinalGradePercent', 'requiresFinalProject', 'absenceLimitPercent', 'gradeScheme'] as const;

export const levelSchema = z.object({
  id: z.string().max(40).optional(),
  programId: z.string().max(40),
  // academic
  nameAr: z.string().trim().min(1).max(80).optional(),
  nameEn: z.string().trim().min(1).max(80).optional(),
  durationWeeks: z.coerce.number().int().min(1).max(104).optional(),
  sessionsCount: z.coerce.number().int().min(1).max(200).optional(),
  minAttendancePercent: z.coerce.number().int().min(0).max(100).optional(),
  minFinalGradePercent: z.coerce.number().int().min(0).max(100).optional(),
  requiresFinalProject: z.boolean().optional(),
  absenceLimitPercent: z.coerce.number().int().min(0).max(100).nullable().optional(),
  gradeScheme: gradeSchemeSchema.optional(),
  // commercial
  price: z.coerce.number().int().min(0).max(100_000_000).optional(), // minor units
  defaultCapacity: z.coerce.number().int().min(1).max(500).optional(),
  isActive: z.boolean().optional(),
});

export const sessionPlansSchema = z.object({
  levelId: z.string().max(40),
  plans: z
    .array(z.object({ id: z.string().max(40).optional(), titleAr: z.string().trim().min(1).max(160), titleEn: z.string().trim().min(1).max(160), objectives: z.string().trim().max(2000).optional(), durationMinutes: z.coerce.number().int().min(15).max(600) }))
    .min(1)
    .max(200),
});

export const prerequisitesSchema = z.object({
  levelId: z.string().max(40),
  items: z.array(z.object({ requiredLevelId: z.string().max(40), allowPlacementTestBypass: z.boolean() })).max(10),
});

export const briefSchema = z.object({
  levelId: z.string().max(40),
  titleAr: z.string().trim().min(2).max(160),
  titleEn: z.string().trim().min(2).max(160),
  description: z.string().trim().min(2).max(5000),
  deadlineOffsetDays: z.coerce.number().int().min(0).max(120),
  rubric: z.object({
    name: z.string().trim().min(2).max(120),
    passPercent: z.coerce.number().int().min(0).max(100).nullable().optional(),
    criteria: z
      .array(z.object({ nameAr: z.string().trim().min(1).max(120), nameEn: z.string().trim().min(1).max(120), description: z.string().trim().max(500).optional(), maxScore: z.coerce.number().int().min(1).max(1000), weight: z.coerce.number().int().min(0).max(100) }))
      .min(1)
      .max(20)
      .refine((xs) => xs.reduce((s, x) => s + x.weight, 0) === 100, 'weightsMustSum100'),
  }),
});
