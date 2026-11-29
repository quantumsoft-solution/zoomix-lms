/**
 * Notifications (docs/03 §C, docs/14 §1 outbox). In-app row + OutboxEvent per external channel, written in
 * the caller's transaction. A job relays the outbox after commit, so a provider failure never breaks the action.
 */
import type { Prisma } from '@prisma/client';
import type { Db } from '../db/prisma';

export type Channel = 'inApp' | 'email' | 'sms' | 'whatsapp';

export interface NotifyInput {
  userId: string;
  type: string;
  title: string;
  body?: string;
  link?: string;
  data?: Record<string, unknown>;
  channels?: Channel[];
}

export async function notify(db: Db, n: NotifyInput) {
  const channels = n.channels ?? ['inApp'];
  if (channels.includes('inApp')) {
    await db.notification.create({
      data: { userId: n.userId, type: n.type, title: n.title, body: n.body, link: n.link, data: (n.data ?? undefined) as Prisma.InputJsonValue | undefined },
    });
  }
  for (const ch of channels.filter((c) => c !== 'inApp')) {
    await db.outboxEvent.create({
      data: { type: `notify.${ch}`, payload: { userId: n.userId, type: n.type, title: n.title, body: n.body ?? null, link: n.link ?? null, data: n.data ?? {} } as Prisma.InputJsonValue },
    });
  }
}
