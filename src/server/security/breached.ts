/**
 * Breached-password check (docs/12 §2.1, ASVS V2.1.7): local list always + optional HIBP k-anonymity.
 * Only the first 5 hex chars of SHA-1 ever leave the server. 2s timeout; on failure fall back to local list.
 */
import { createHash } from 'node:crypto';
import { LOCAL_BREACHED } from './breached-list';

export async function isBreachedPassword(pw: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const lower = pw.toLowerCase();
  if (LOCAL_BREACHED.has(lower)) return true;
  if (process.env.HIBP_ENABLED !== 'true') return false;
  const sha = createHash('sha1').update(pw).digest('hex').toUpperCase();
  const prefix = sha.slice(0, 5);
  const suffix = sha.slice(5);
  try {
    const res = await fetchImpl(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { 'Add-Padding': 'true', 'User-Agent': 'lms-password-check' },
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return false;
    const body = await res.text();
    return body.split('\n').some((line) => {
      const [suf, count] = line.trim().split(':');
      return suf === suffix && Number(count) > 0;
    });
  } catch {
    return false; // provider outage must not block users (docs/14 §3)
  }
}
