import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Bell } from 'lucide-react';
import { requireUserCtx } from '@/server/auth/session';
import { Card, PageHeader } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { formatDate } from '@/lib/format';
import { A } from '@/components/ui/a';

export default async function NotificationsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { user, ctx } = await requireUserCtx(locale);
  const t = await getTranslations();
  const rows = await ctx.db.notification.findMany({ where: { academyId: user.academyId, userId: user.id }, orderBy: { createdAt: 'desc' }, take: 50 });
  if (rows.some((r) => !r.readAt)) await ctx.db.notification.updateMany({ where: { academyId: user.academyId, userId: user.id, readAt: null }, data: { readAt: new Date() } });
  const title = (type: string, fallback: string) => (t.has(`notifications.types.${type}`) ? t(`notifications.types.${type}`) : fallback || t('notifications.types.generic'));
  return (
    <>
      <PageHeader title={t('notifications.title')} />
      <Card>
        {rows.length === 0 ? (
          <EmptyState title={t('notifications.empty')} description={t('notifications.emptyBody')} />
        ) : (
          <ul>
            {rows.map((n) => (
              <li key={n.id} className="flex gap-3 py-3 border-b border-border last:border-0">
                <span className={`size-9 rounded-[10px] grid place-items-center ${n.readAt ? 'bg-surface-2 text-muted' : 'bg-primary-50 text-primary-600'}`}><Bell className="size-[18px]" /></span>
                <div className="flex-1 min-w-0">
                  <b className="block font-semibold">{n.link ? <A href={n.link} className="hover:text-primary-600">{title(n.type, n.title)}</A> : title(n.type, n.title)}</b>
                  {n.body ? <p className="text-small text-muted">{n.body}</p> : null}
                  <span className="text-caption text-subtle">{formatDate(n.createdAt, locale, { dateStyle: 'medium', timeStyle: 'short' })}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
