/**
 * Field-level encryption (AES-256-GCM, versioned keyring) + HMAC lookups — docs/12 §4.3.
 * Ciphertext format: "v1.<kid>.<iv b64url>.<tag b64url>.<data b64url>"
 */
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

function keyring(): { active: string; keys: Map<string, Buffer> } {
  const raw = process.env.FIELD_ENC_KEYS ?? '';
  const keys = new Map<string, Buffer>();
  let active = '';
  for (const part of raw.split(',').map((x) => x.trim()).filter(Boolean)) {
    const idx = part.indexOf(':');
    const kid = part.slice(0, idx);
    const key = Buffer.from(part.slice(idx + 1), 'base64');
    if (!kid || key.length !== 32) throw new Error('FIELD_ENC_KEYS: each entry must be kid:base64(32 bytes)');
    keys.set(kid, key);
    if (!active) active = kid;
  }
  if (!active) throw new Error('FIELD_ENC_KEYS is not configured');
  return { active, keys };
}

export function encryptField(plain: string): string {
  const { active, keys } = keyring();
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', keys.get(active)!, iv, { authTagLength: 16 });
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', active, iv.toString('base64url'), c.getAuthTag().toString('base64url'), data.toString('base64url')].join('.');
}

export function decryptField(blob: string): string {
  const [v, kid, iv, tag, data] = blob.split('.');
  if (v !== 'v1') throw new Error('decryptField: unknown version');
  const key = keyring().keys.get(kid);
  if (!key) throw new Error('decryptField: unknown key id');
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'), { authTagLength: 16 });
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
}

/** Deterministic keyed hash for lookups/uniqueness (national ID) and OTP storage. Scoped per academy. */
export function hmac(value: string, scope = ''): string {
  const key = process.env.HMAC_KEY;
  if (!key || key.length < 32) throw new Error('HMAC_KEY is not configured');
  return createHmac('sha256', key).update(scope).update('\0').update(value).digest('hex');
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Masking for lists (docs/12 §4.4): 01012345678 → 010•••••678 */
export function maskTail(v: string | null | undefined, keepStart = 3, keepEnd = 3): string {
  if (!v) return '';
  if (v.length <= keepStart + keepEnd) return '•'.repeat(v.length);
  return v.slice(0, keepStart) + '•'.repeat(v.length - keepStart - keepEnd) + v.slice(-keepEnd);
}
