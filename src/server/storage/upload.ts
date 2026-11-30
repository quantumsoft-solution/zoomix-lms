/**
 * Upload validation (docs/12 §3, V12): per-purpose MIME allowlist, magic-byte sniffing (declared vs actual),
 * size caps, random tenant-prefixed keys, virus-scan hook. Returns metadata to store on the owning record.
 */
import { fileTypeFromBuffer } from 'file-type';
import { DomainError } from '../core/errors';
import { makeKey, maxUploadBytes, putTenantObject, type Purpose } from './storage';

const ALLOW: Record<'content' | 'submissions' | 'avatars', { ext: string[]; mime: string[] }> = {
  content: { ext: ['pdf', 'pptx', 'docx', 'xlsx', 'png', 'jpg', 'zip'], mime: ['application/pdf', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'image/png', 'image/jpeg', 'application/zip'] },
  submissions: { ext: ['pdf', 'pptx', 'docx', 'xlsx', 'png', 'jpg', 'zip', 'txt'], mime: ['application/pdf', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'image/png', 'image/jpeg', 'application/zip', 'text/plain'] },
  avatars: { ext: ['png', 'jpg'], mime: ['image/png', 'image/jpeg'] },
};

export interface VirusScanner {
  scan(buf: Buffer): Promise<'clean' | 'infected'>;
}
/** ClamAV when CLAMAV_HOST is set (fail closed); otherwise a no-op (dev/test, or until clamd is provisioned — D63). */
export const virusScanner: VirusScanner = {
  scan: async (buf) => {
    const host = process.env.CLAMAV_HOST;
    if (!host) return 'clean';
    const { clamdScan } = await import('./clamav');
    return clamdScan(buf, { host, port: Number(process.env.CLAMAV_PORT ?? 3310) });
  },
};

export interface StoredFile {
  key: string;
  name: string;
  size: number;
  mime: string;
}

export async function validateAndStore(academyId: string, purpose: keyof typeof ALLOW, file: { name: string; type: string; bytes: Buffer }): Promise<StoredFile> {
  const rule = ALLOW[purpose];
  if (file.bytes.length === 0 || file.bytes.length > maxUploadBytes()) throw new DomainError('fileTooLarge', { maxMb: Math.round(maxUploadBytes() / 1048576) }, 413);
  const ext = (file.name.split('.').pop() ?? '').toLowerCase();
  if (!rule.ext.includes(ext === 'jpeg' ? 'jpg' : ext)) throw new DomainError('fileTypeNotAllowed', {}, 415);
  // magic bytes: the real type must be allowed and agree with the extension (txt has no signature)
  const sniffed = await fileTypeFromBuffer(file.bytes);
  if (ext === 'txt') {
    if (sniffed) throw new DomainError('fileTypeNotAllowed', {}, 415);
  } else {
    if (!sniffed || !rule.mime.includes(sniffed.mime)) throw new DomainError('fileTypeNotAllowed', {}, 415);
    const okExt = sniffed.ext === ext || (sniffed.ext === 'jpg' && ext === 'jpeg') || (sniffed.ext === 'zip' && ['docx', 'pptx', 'xlsx'].includes(ext));
    if (!okExt) throw new DomainError('fileTypeNotAllowed', {}, 415);
  }
  if ((await virusScanner.scan(file.bytes)) !== 'clean') throw new DomainError('fileInfected', {}, 422);
  const key = makeKey(academyId, purpose as Purpose, ext);
  await putTenantObject(academyId, key, file.bytes, sniffed?.mime ?? 'text/plain');
  return { key, name: file.name.slice(0, 200).replace(/[^\p{L}\p{N}._ -]/gu, '_'), size: file.bytes.length, mime: sniffed?.mime ?? 'text/plain' };
}
