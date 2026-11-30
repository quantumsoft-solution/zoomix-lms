import { hash, verify } from '@node-rs/argon2';

// argon2id (algorithm 2) — OWASP recommended parameters
const OPTS = { memoryCost: 19456, timeCost: 2, parallelism: 1, algorithm: 2 } as const;

export function hashPassword(plain: string): Promise<string> {
  return hash(plain, OPTS);
}

export async function verifyPassword(hashStr: string, plain: string): Promise<boolean> {
  try {
    return await verify(hashStr, plain);
  } catch {
    return false;
  }
}

const COMMON = new Set([
  'password123',
  'password1234',
  'qwerty12345',
  '1234567890a',
  'zoomix12345',
  'welcome1234',
  'admin123456',
  'abc123456789',
  'iloveyou123',
  'p@ssw0rd123',
]);

/** M1 password policy: min 10 chars, letters + numbers, not in common list. Returns error keys. */
export function passwordPolicyErrors(pw: string): string[] {
  const errs: string[] = [];
  if (pw.length < 10) errs.push('tooShort');
  if (pw.length > 128) errs.push('tooLong'); // ASVS V2.1.2 (also caps argon2 work per attempt)
  if (!/[A-Za-z؀-ۿ]/.test(pw) || !/\d/.test(pw)) errs.push('lettersAndNumbers');
  if (COMMON.has(pw.toLowerCase())) errs.push('common');
  return errs;
}
