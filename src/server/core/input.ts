/** Input hygiene shared by Server Actions and route handlers. */

/** Deep check for NUL characters in any string of the input (files are not inspected). */
export function hasNul(v: unknown, depth = 0): boolean {
  if (depth > 8 || v == null) return false;
  if (typeof v === 'string') return v.includes('\u0000');
  if (Array.isArray(v)) return v.some((x) => hasNul(x, depth + 1));
  if (typeof v === 'object' && !(v instanceof Blob)) return Object.values(v as Record<string, unknown>).some((x) => hasNul(x, depth + 1));
  return false;
}
