import { describe, expect, it } from 'vitest';
import { base32Encode, hotp, totpNow, verifyTotp, timeStep, generateRecoveryCodes } from '@/server/security/totp';
import { decryptField, encryptField, hmac, maskTail } from '@/server/security/crypto';
import { classifyHost, type HostConfig } from '@/server/tenancy/host';
import { CircuitBreaker, withTimeout } from '@/server/reliability/timeout';
import { isBreachedPassword } from '@/server/security/breached';
import { passwordPolicyErrors } from '@/server/auth/password';
import { progressiveDelayMs, normalizeIdentifier, requires2fa } from '@/server/services/auth';

describe('TOTP (RFC 6238 / 4226)', () => {
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  it('matches RFC 4226 HOTP vectors', () => {
    expect(['755224', '287082', '359152', '969429'].map((_, i) => hotp(secret, i))).toEqual(['755224', '287082', '359152', '969429']);
  });
  it('matches RFC 6238 vector at T=59 (6 digits)', () => {
    expect(totpNow(secret, 59_000)).toBe('287082');
  });
  it('accepts ±1 step and rejects replay', () => {
    const now = 1_800_000_000_000;
    const code = totpNow(secret, now - 30_000);
    const step = verifyTotp(secret, code, null, now);
    expect(step).toBe(timeStep(now) - 1);
    expect(verifyTotp(secret, code, step, now)).toBeNull();
    expect(verifyTotp(secret, '000000', null, now)).toBeNull();
  });
  it('recovery codes are unique and formatted', () => {
    const codes = generateRecoveryCodes();
    expect(new Set(codes).size).toBe(10);
    expect(codes[0]).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{2}$/);
  });
});

describe('field encryption & hmac (docs/12 §4.3)', () => {
  it('round-trips and uses a random IV', () => {
    const a = encryptField('29801011234567');
    const b = encryptField('29801011234567');
    expect(a).not.toBe(b);
    expect(decryptField(a)).toBe('29801011234567');
    expect(a).not.toContain('2980101');
  });
  it('detects tampering', () => {
    const a = encryptField('secret');
    const parts = a.split('.');
    parts[4] = Buffer.from('xxxxxx').toString('base64url');
    expect(() => decryptField(parts.join('.'))).toThrow();
  });
  it('hmac is deterministic and scoped', () => {
    expect(hmac('x', 'a')).toBe(hmac('x', 'a'));
    expect(hmac('x', 'a')).not.toBe(hmac('x', 'b'));
  });
  it('masks PII', () => expect(maskTail('01012345678')).toBe('010•••••678'));
});

describe('host classification (docs/15 §2)', () => {
  const cfg: HostConfig = { baseDomain: 'zoomix-lms.app', platformHost: 'console.zoomix-lms.app', production: true };
  it('subdomain → tenant slug', () => expect(classifyHost('zoomix.zoomix-lms.app:443', cfg)).toEqual({ kind: 'tenant', slug: 'zoomix' }));
  it('platform host', () => expect(classifyHost('console.zoomix-lms.app', cfg)).toEqual({ kind: 'platform' }));
  it('custom domain', () => expect(classifyHost('lms.zoomix.academy', cfg)).toEqual({ kind: 'tenant', domain: 'lms.zoomix.academy' }));
  it('bare base domain in production → unknown', () => expect(classifyHost('zoomix-lms.app', cfg).kind).toBe('unknown'));
  it('dev default tenant only outside production', () => {
    expect(classifyHost('localhost:3000', { ...cfg, baseDomain: 'localhost', production: false, devDefaultTenant: 'zoomix' })).toEqual({ kind: 'tenant', slug: 'zoomix' });
  });
  it('rejects junk / nested subdomains', () => {
    expect(classifyHost('a.b.zoomix-lms.app', cfg).kind).toBe('unknown');
    expect(classifyHost('evil host', cfg).kind).toBe('unknown');
  });
});

describe('reliability primitives (docs/14 §3)', () => {
  it('timeout rejects slow calls', async () => {
    await expect(withTimeout(new Promise((r) => setTimeout(r, 200)), 20, 'slow')).rejects.toThrow(/timed out/);
  });
  it('circuit breaker opens after threshold, half-opens after cool-down', async () => {
    let t = 0;
    const cb = new CircuitBreaker('sms', 3, 60_000, 30_000, () => t);
    const fail = () => cb.exec(async () => { throw new Error('down'); });
    for (let i = 0; i < 3; i++) await expect(fail()).rejects.toThrow('down');
    expect(cb.state).toBe('open');
    await expect(cb.exec(async () => 1)).rejects.toThrow(/open/);
    t = 31_000;
    expect(cb.state).toBe('half-open');
    expect(await cb.exec(async () => 1)).toBe(1);
    expect(cb.state).toBe('closed');
  });
});

describe('password policy & breached check (docs/12 §2.1)', () => {
  it('policy', () => {
    expect(passwordPolicyErrors('short1')).toContain('tooShort');
    expect(passwordPolicyErrors('onlyletterslong')).toContain('lettersAndNumbers');
    expect(passwordPolicyErrors('Zoomix@2026')).toEqual([]);
  });
  it('local breached list', async () => {
    expect(await isBreachedPassword('password123')).toBe(true);
    expect(await isBreachedPassword('Qx7-tablet-Moon-91')).toBe(false);
  });
  it('HIBP k-anonymity sends only a 5-char prefix and survives outages', async () => {
    process.env.HIBP_ENABLED = 'true';
    let url = '';
    const fake = (async (u: string) => {
      url = u;
      return new Response('0018A45C4D1DEF81644B54AB7F969B88D65:1\n');
    }) as unknown as typeof fetch;
    await isBreachedPassword('Qx7-tablet-Moon-91', fake);
    expect(url).toMatch(/\/range\/[0-9A-F]{5}$/);
    const down = (async () => { throw new Error('down'); }) as unknown as typeof fetch;
    expect(await isBreachedPassword('Qx7-tablet-Moon-91', down)).toBe(false);
    process.env.HIBP_ENABLED = 'false';
  });
  it('progressive delay', () => {
    expect([0, 2, 3, 4, 5, 9].map(progressiveDelayMs)).toEqual([0, 0, 1000, 2000, 4000, 8000]);
  });
  it('identifier normalization', () => {
    expect(normalizeIdentifier(' Admin@Zoomix.Academy ')).toEqual({ email: 'admin@zoomix.academy' });
    expect(normalizeIdentifier('+20 101 234 5678')).toEqual({ phone: '01012345678' });
  });
  it('2FA mandatory for ADMIN & MANAGER regardless of settings', () => {
    expect(requires2fa('ADMIN', [])).toBe(true);
    expect(requires2fa('MANAGER', [])).toBe(true);
    expect(requires2fa('INSTRUCTOR', [])).toBe(false);
    expect(requires2fa('INSTRUCTOR', ['INSTRUCTOR'])).toBe(true);
  });
});

describe('path deployment: single-tenant mode (D39)', () => {
  it('maps any non-platform host to the configured tenant; platform host stays platform', () => {
    const cfg: HostConfig = { baseDomain: 'localhost', platformHost: 'zoomix-lms-console.vercel.app', production: true, singleTenantSlug: 'zoomix' };
    expect(classifyHost('quantumsoft.solutions', cfg)).toEqual({ kind: 'tenant', slug: 'zoomix' });
    expect(classifyHost('zoomix-lms.vercel.app', cfg)).toEqual({ kind: 'tenant', slug: 'zoomix' });
    expect(classifyHost('zoomix-lms-console.vercel.app', cfg)).toEqual({ kind: 'platform' });
  });
});

describe('Phase 6 ASVS fixes', () => {
  it('V2.1.2: passwords longer than 128 characters are rejected; 64-char passphrases allowed', async () => {
    const { passwordPolicyErrors } = await import('@/server/auth/password');
    expect(passwordPolicyErrors(`${'a1'.repeat(32)}`)).toEqual([]);
    expect(passwordPolicyErrors(`${'a1'.repeat(65)}`)).toContain('tooLong');
  });
  it('error text scrubbing removes emails, phones and national IDs before error tracking', async () => {
    const { scrubText } = await import('@/server/observability/errors');
    expect(scrubText('dup user a.b@x.com 01012345678 nid 29001011234567')).toBe('dup user [email] [phone] nid [nid]');
  });
});

describe('NUL-byte input (ZAP Phase 6 finding)', () => {
  it('hasNul finds NUL in nested strings; files and plain values pass', async () => {
    const { hasNul } = await import('@/server/core/input');
    expect(hasNul({ a: 'ok', b: ['x', { c: 'bad\u0000' }] })).toBe(true);
    expect(hasNul({ a: 'ok', n: 1, d: new Date(), f: new Blob(['\u0000']) })).toBe(false);
  });
});
