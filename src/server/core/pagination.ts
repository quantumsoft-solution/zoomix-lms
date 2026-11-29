/** Keyset pagination on (createdAt DESC, id DESC) — docs/13 §2. Never offset-based, never unbounded. */
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export function decodeCursor(c?: string | null): { createdAt: Date; id: string } | null {
  if (!c) return null;
  try {
    const [ts, id] = Buffer.from(c, 'base64url').toString('utf8').split('|');
    const d = new Date(ts);
    if (Number.isNaN(d.getTime()) || !id) return null;
    return { createdAt: d, id };
  } catch {
    return null;
  }
}

export function encodeCursor(row: { createdAt: Date; id: string }) {
  return Buffer.from(`${row.createdAt.toISOString()}|${row.id}`).toString('base64url');
}

/** Prisma where-fragment for "after cursor" in DESC order. */
export function afterCursor(c: { createdAt: Date; id: string } | null) {
  if (!c) return {};
  return { OR: [{ createdAt: { lt: c.createdAt } }, { createdAt: c.createdAt, id: { lt: c.id } }] };
}

export function toPage<T extends { createdAt: Date; id: string }>(rows: T[], take: number): Page<T> {
  const hasMore = rows.length > take;
  const items = hasMore ? rows.slice(0, take) : rows;
  return { items, nextCursor: hasMore ? encodeCursor(items[items.length - 1]) : null };
}
