/** PDPL (Law 151/2020) consent — docs/12 §4.5. Bump the version when the privacy notice text changes. */
export const CONSENT_VERSION = '2026-11';

/** Age in whole years at `now` (birth dates are stored at 00:00 UTC). */
export function ageAt(birthDate: Date, now = new Date()): number {
  let a = now.getUTCFullYear() - birthDate.getUTCFullYear();
  const m = now.getUTCMonth() - birthDate.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < birthDate.getUTCDate())) a--;
  return a;
}

export const isMinor = (birthDate?: Date | null, now = new Date()) => (birthDate ? ageAt(birthDate, now) < 18 : false);
