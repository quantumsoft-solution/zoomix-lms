/**
 * RFC 6238 TOTP (SHA-1, 6 digits, 30s) + RFC 4648 base32 — docs/12 §2.4. Replay-protected via lastStep.
 */
import { createHmac, randomBytes } from 'node:crypto';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.replace(/=+$/, '').replace(/\s/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw new Error('invalid base32');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export const generateTotpSecret = () => base32Encode(randomBytes(20));

export function hotp(secretB32: string, counter: number, digits = 6): string {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const h = createHmac('sha1', base32Decode(secretB32)).update(buf).digest();
  const off = h[h.length - 1] & 0xf;
  const code = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(code % 10 ** digits).padStart(digits, '0');
}

export const timeStep = (now = Date.now(), period = 30) => Math.floor(now / 1000 / period);

export function totpNow(secretB32: string, now = Date.now()) {
  return hotp(secretB32, timeStep(now));
}

/**
 * Verify with ±1 step window. Returns the matched step (persist as lastStep) or null.
 * Rejects steps ≤ lastStep (replay).
 */
export function verifyTotp(secretB32: string, code: string, lastStep: number | null | undefined, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const cur = timeStep(now);
  for (const step of [cur - 1, cur, cur + 1]) {
    if (lastStep != null && step <= lastStep) continue;
    if (hotp(secretB32, step) === code) return step;
  }
  return null;
}

export function otpauthUrl(secretB32: string, account: string, issuer: string) {
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secretB32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

/** 10 recovery codes like "k7f3-9xq2-m4" (10 chars of entropy, shown once). */
export function generateRecoveryCodes(n = 10): string[] {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: n }, () => {
    const b = randomBytes(10);
    const s = Array.from(b, (x) => alphabet[x % alphabet.length]).join('');
    return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 10)}`;
  });
}
