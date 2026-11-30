/**
 * Object storage (docs/12 §3, docs/15 §4.3). Keys are ALWAYS `{academyId}/{purpose}/{id}[.ext]`; the signer
 * refuses keys outside the caller's academy prefix. Signed URLs live ≤ 5 minutes, attachment disposition.
 * Driver: S3 (SeaweedFS in dev) or in-memory (tests).
 */
import { randomUUID } from 'node:crypto';
import { CreateBucketCommand, DeleteObjectsCommand, GetObjectCommand, HeadBucketCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createHmac } from 'node:crypto';
import { CircuitBreaker, withTimeout } from '../reliability/timeout';
import { tenantDb } from '../db/prisma';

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
  /** Keys under a prefix (bounded). */
  list(prefix: string, max?: number): Promise<string[]>;
  deletePrefix(prefix: string): Promise<number>;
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
  async list(prefix: string, max = 50_000) {
    await this.ensure();
    const keys: string[] = [];
    let token: string | undefined;
    do {
      const r = await this.client.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, ContinuationToken: token }));
      for (const o of r.Contents ?? []) if (o.Key) keys.push(o.Key);
      token = r.IsTruncated ? r.NextContinuationToken : undefined;
    } while (token && keys.length < max);
    return keys;
  }
  async deletePrefix(prefix: string) {
    const keys = await this.list(prefix);
    for (let i = 0; i < keys.length; i += 1000) await this.client.send(new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: keys.slice(i, i + 1000).map((Key) => ({ Key })) } }));
    return keys.length;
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
  async list(prefix: string) {
    return [...this.files.keys()].filter((k) => k.startsWith(prefix));
  }
  async deletePrefix(prefix: string) {
    const ks = await this.list(prefix);
    for (const k of ks) this.files.delete(k);
    return ks.length;
  }
  async signedGetUrl(key: string, _f: string, ttl: number) {
    return `memory://${key}?ttl=${Math.min(ttl, SIGNED_URL_TTL_SECONDS)}`;
  }
}

/** Signed app URL for DB-stored objects: /api/files?key&exp&sig (HMAC, ≤ 5 min) — same contract as S3 URLs. */
export function signFileToken(key: string, exp: number, filename: string) {
  return createHmac('sha256', process.env.SESSION_SECRET ?? 'dev').update(`${key}|${exp}|${filename}`).digest('base64url');
}

/** Postgres fallback (D45): bytes in StoredObject (tenant-scoped, RLS). 4 MB cap enforced at upload. */
class DbDriver implements StorageDriver {
  private db(key: string) {
    return tenantDb(key.split('/')[0]);
  }
  async put(key: string, body: Buffer, contentType: string) {
    await this.db(key).storedObject.create({ data: { key, contentType, size: body.length, data: new Uint8Array(body) } });
  }
  async get(key: string) {
    const r = await this.db(key).storedObject.findFirst({ where: { key } });
    return r ? Buffer.from(r.data) : null;
  }
  async list(prefix: string, max = 50_000) {
    return (await this.db(prefix).storedObject.findMany({ where: { key: { startsWith: prefix } }, select: { key: true }, take: max })).map((r) => r.key);
  }
  async deletePrefix(prefix: string) {
    return (await this.db(prefix).storedObject.deleteMany({ where: { key: { startsWith: prefix } } })).count;
  }
  async signedGetUrl(key: string, filename: string, ttl: number) {
    const exp = Math.floor(Date.now() / 1000) + Math.min(ttl, SIGNED_URL_TTL_SECONDS);
    const base = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/api/files`;
    return `${base}?${new URLSearchParams({ key, exp: String(exp), name: filename, sig: signFileToken(key, exp, filename) })}`;
  }
}

let driver: StorageDriver | null = null;
export const storageKind = () => (process.env.NODE_ENV === 'test' ? 'memory' : process.env.S3_ENDPOINT ? 's3' : 'db');
export function storage(): StorageDriver {
  driver ??= storageKind() === 'memory' ? new MemoryDriver() : storageKind() === 's3' ? new S3Driver() : new DbDriver();
  return driver;
}
export const maxUploadBytes = () => (storageKind() === 'db' ? 4 * 1024 * 1024 : 200 * 1024 * 1024);

/** Tenant-checked wrappers — the only API services use. */
export async function putTenantObject(academyId: string, key: string, body: Buffer, contentType: string) {
  assertTenantKey(academyId, key);
  await storage().put(key, body, contentType);
}

export async function signTenantUrl(academyId: string, key: string, filename: string) {
  assertTenantKey(academyId, key);
  return storage().signedGetUrl(key, filename, SIGNED_URL_TTL_SECONDS);
}

export async function listTenantObjects(academyId: string) {
  return storage().list(`${academyId}/`);
}
export async function getTenantObject(academyId: string, key: string) {
  assertTenantKey(academyId, key);
  return storage().get(key);
}
/** Delete one object (keys are unique random ids, so the prefix match hits exactly this key). */
export async function deleteTenantObject(academyId: string, key: string) {
  assertTenantKey(academyId, key);
  return storage().deletePrefix(key);
}
export async function deleteTenantObjects(academyId: string) {
  return storage().deletePrefix(`${academyId}/`);
}
