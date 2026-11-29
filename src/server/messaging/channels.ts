/**
 * Messaging channels (docs/05 M14): Email (SMTP → Mailpit in dev) and SMS/WhatsApp behind an interface with a
 * Console driver. All calls have timeouts + a circuit breaker (docs/14 §3).
 */
import nodemailer from 'nodemailer';
import { CircuitBreaker, withTimeout } from '../reliability/timeout';
import { log } from '../observability/logger';

export interface OutboundMessage {
  to: string;
  subject?: string;
  text: string;
  html?: string;
}

export interface MessagingChannel {
  readonly name: 'email' | 'sms' | 'whatsapp';
  send(msg: OutboundMessage): Promise<void>;
}

const breakers = new Map<string, CircuitBreaker>();
const breaker = (name: string) => breakers.get(name) ?? breakers.set(name, new CircuitBreaker(name)).get(name)!;

let transport: ReturnType<typeof nodemailer.createTransport> | null = null;
export const emailChannel: MessagingChannel = {
  name: 'email',
  async send(msg) {
    transport ??= nodemailer.createTransport({
      host: process.env.SMTP_HOST ?? 'localhost',
      port: Number(process.env.SMTP_PORT ?? 1025),
      secure: false,
      connectionTimeout: 5000,
      socketTimeout: 10000,
    });
    await breaker('email').exec(() =>
      withTimeout(
        transport!.sendMail({ from: process.env.MAIL_FROM, to: msg.to, subject: msg.subject, text: msg.text, html: msg.html }),
        10_000,
        'smtp',
      ),
    );
  },
};

/** Console driver: logs a redacted line; real providers plug in behind the same interface. */
export const consoleSmsChannel: MessagingChannel = {
  name: 'sms',
  async send(msg) {
    log.info('sms.console', { to: msg.to.replace(/\d(?=\d{3})/g, '•'), chars: msg.text.length });
  },
};

export const consoleWhatsAppChannel: MessagingChannel = { ...consoleSmsChannel, name: 'whatsapp' };

/** No SMTP configured (e.g. a fresh deployment): log instead of failing and retrying forever. */
export const consoleEmailChannel: MessagingChannel = {
  name: 'email',
  async send(msg) {
    log.info('email.console', { to: msg.to.replace(/^(.).*(@.*)$/, '$1•••$2'), subject: msg.subject });
  },
};

export function channelFor(name: string): MessagingChannel {
  if (name === 'email') return process.env.SMTP_HOST ? emailChannel : consoleEmailChannel;
  if (name === 'whatsapp') return consoleWhatsAppChannel;
  return consoleSmsChannel;
}
