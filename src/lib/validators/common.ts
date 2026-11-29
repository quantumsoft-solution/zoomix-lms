import { z } from 'zod';

/** Empty string from a form → undefined, BEFORE validation (z.string().or(literal('')) would keep ''). */
export const blankToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
export const optionalId = z.preprocess(blankToUndefined, z.string().max(40).optional());
export const optionalUrl = z.preprocess(blankToUndefined, z.url().max(500).optional());
