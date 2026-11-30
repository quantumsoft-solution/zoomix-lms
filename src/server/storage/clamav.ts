/**
 * ClamAV adapter (docs/12 §3, ASVS V12.4.2) — clamd INSTREAM over TCP. Enabled when CLAMAV_HOST is set.
 * Fail closed: if the scanner can't answer within the timeout, the upload is rejected as retryable (`scanUnavailable`),
 * so an unscanned file never becomes visible.
 */
import net from 'node:net';
import { DomainError } from '../core/errors';

const CHUNK = 64 * 1024;

export function clamdScan(buf: Buffer, opts: { host: string; port: number; timeoutMs?: number }): Promise<'clean' | 'infected'> {
  return new Promise((resolve, reject) => {
    const sock = net.createConnection({ host: opts.host, port: opts.port });
    let reply = '';
    const fail = () => {
      sock.destroy();
      reject(new DomainError('scanUnavailable', {}, 503));
    };
    sock.setTimeout(opts.timeoutMs ?? 10_000, fail);
    sock.on('error', fail);
    sock.on('connect', () => {
      sock.write('zINSTREAM\0');
      for (let i = 0; i < buf.length; i += CHUNK) {
        const part = buf.subarray(i, i + CHUNK);
        const len = Buffer.alloc(4);
        len.writeUInt32BE(part.length, 0);
        sock.write(len);
        sock.write(part);
      }
      sock.write(Buffer.alloc(4)); // zero-length chunk = end of stream
    });
    sock.on('data', (d) => (reply += d.toString('utf8')));
    sock.on('end', () => {
      const r = reply.replace(/\0/g, '').trim();
      if (/\bOK$/.test(r)) resolve('clean');
      else if (/FOUND$/.test(r)) resolve('infected');
      else reject(new DomainError('scanUnavailable', {}, 503));
    });
  });
}
