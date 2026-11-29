import { getTranslations } from 'next-intl/server';
import { Card, PageHeader } from '@/components/ui/card';
import { StatusChip, ModeChip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { formatDate } from '@/lib/format';
import { listRequests } from '@/server/services/registration';
import type { UserCtx } from '@/server/ctx';
import { RequestActions } from './request-card';

const COLUMNS = ['NEW', 'CONTACTED', 'PLACEMENT_SCHEDULED', 'ACCEPTED', 'ENROLLED'] as const;

export async function RequestsPage({ ctx, locale, registerBase }: { ctx: UserCtx; locale: string; registerBase: string }) {
  const t = await getTranslations();
  const ar = locale === 'ar';
  const rows = await listRequests(ctx, { take: 200 });
  return (
    <>
      <PageHeader title={t('req.title')} />
      {rows.length === 0 ? <Card><EmptyState title={t('req.empty')} /></Card> : null}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
        {COLUMNS.map((col) => {
          const items = rows.filter((r) => r.status === col);
          return (
            <section key={col} className="flex flex-col gap-2.5 min-w-0">
              <h2 className="flex items-center justify-between text-small font-semibold"><StatusChip status={col} label={t(`status.${col}`)} /><span className="num text-muted">{items.length}</span></h2>
              {items.map((r) => {
                const notes = (r.notes as { text: string; at: string }[]) ?? [];
                return (
                  <Card key={r.id} className="p-3.5">
                    <b className="block">{r.name}</b>
                    <bdi dir="ltr" className="text-small text-muted">{r.phone}</bdi>
                    <p className="text-caption mt-1">{r.program.code} · {ar ? r.program.nameAr : r.program.nameEn}</p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      {r.preferredMode ? <ModeChip mode={r.preferredMode} label={t(`mode.${r.preferredMode}`)} /> : null}
                      <span className="text-caption text-subtle">{formatDate(r.createdAt, locale)}</span>
                    </div>
                    {notes.slice(-2).map((n) => <p key={n.at} className="text-caption text-muted mt-1 border-s-2 border-border ps-2">{n.text}</p>)}
                    <RequestActions id={r.id} status={r.status} phone={r.phone} registerHref={`${registerBase}?request=${r.id}`} />
                  </Card>
                );
              })}
            </section>
          );
        })}
      </div>
    </>
  );
}
