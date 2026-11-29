/**
 * Object storage (docs/12 §3, docs/15 §4.3). Keys are ALWAYS `{academyId}/{purpose}/{id}[.ext]`; the signer
 * refuses keys outside the caller's academy prefix. Signed URLs live ≤ 5 minutes, attachment disposition.
 * Driver: S3 (SeaweedFS in dev) or in-memory (tests).
 */
import { randomUUID } from 'node:crypto';
import { CreateBucketCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { CircuitBreaker, withTimeout } from '../reliability/timeout';

export const SIGNED_URL_TTL_SECONDS = 300;
export type Purpose = 'exports' | 'receipts' | 'certificates' | 'content' | 'submissions' | 'imports' | 'avatars';

export class TenantKeyError extends Error {
  constructor() {
    super('storage key outside tenant prefix');
  }
}

export function makeKey(academyId: string, purpose: Purpose, ext = ''): string {
  if (!/^[a-z0-9]{10,40}$/i.test(academyId)) throw new TenantKeyError();
  return `${academyId}/${purpose}/${randomUUID()}${ext ? `.${ext.replace(/[^a-z0-9]/gi, '')}` : ''}`;
}

export function assertTenantKey(academyId: string, key: string) {
  if (!key.startsWith(`${academyId}/`) || key.includes('..') || key.includes('//')) throw new TenantKeyError();
}

export interface StorageDriver {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  signedGetUrl(key: string, filename: string, ttlSeconds: number): Promise<string>;
  get(key: string): Promise<Buffer | null>;
}

const breaker = new CircuitBreaker('storage');

class S3Driver implements StorageDriver {
  private client = new S3Client({
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION ?? 'us-east-1',
    forcePathStyle: true,
    credentials: { accessKeyId: process.env.S3_ACCESS_KEY ?? 'dev', secretAccessKey: process.env.S3_SECRET_KEY ?? 'dev' },
  });
  private bucket = process.env.S3_BUCKET ?? 'zoomix';
  private ready: Promise<void> | null = null;
  private ensure() {
    this.ready ??= (async () => {
      try {
        await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      } catch {
        await this.client.send(new CreateBucketCommand({ Bucket: this.bucket })).catch(() => {});
      }
    })();
    return this.ready;
  }
  async put(key: string, body: Buffer, contentType: string) {
    await this.ensure();
    await breaker.exec(() => withTimeout(this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType })), 15_000, 's3.put'));
  }
  async get(key: string) {
    await this.ensure();
    const r = await breaker.exec(() => withTimeout(this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key })), 15_000, 's3.get')).catch(() => null);
    if (!r?.Body) return null;
    return Buffer.from(await r.Body.transformToByteArray());
  }
  async signedGetUrl(key: string, filename: string, ttl: number) {
    await this.ensure();
    return getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: this.bucket, Key: key, ResponseContentDisposition: `attachment; filename="${filename.replace(/[^\w.-]/g, '_')}"` }),
      { expiresIn: Math.min(ttl, SIGNED_URL_TTL_SECONDS) },
    );
  }
}

class MemoryDriver implements StorageDriver {
  files = new Map<string, { body: Buffer; type: string }>();
  async put(key: string, body: Buffer, type: string) {
    this.files.set(key, { body, type });
  }
  async get(key: string) {
    return this.files.get(key)?.body ?? null;
  }
  async signedGetUrl(key: string, _f: string, ttl: number) {
    return `memory://${key}?ttl=${Math.min(ttl, SIGNED_URL_TTL_SECONDS)}`;
  }
}

let driver: StorageDriver | null = null;
export function storage(): StorageDriver {
  driver ??= process.env.NODE_ENV === 'test' || !process.env.S3_ENDPOINT ? new MemoryDriver() : new S3Driver();
  return driver;
}

/** Tenant-checked wrappers — the only API services use. */
export async function putTenantObject(academyId: string, key: string, body: Buffer, contentType: string) {
  assertTenantKey(academyId, key);
  await storage().put(key, body, contentType);
}

export async function signTenantUrl(academyId: string, key: string, filename: string) {
  assertTenantKey(academyId, key);
  return storage().signedGetUrl(key, filename, SIGNED_URL_TTL_SECONDS);
}
