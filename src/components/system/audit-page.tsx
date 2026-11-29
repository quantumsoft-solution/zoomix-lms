import { getTranslations } from 'next-intl/server';
import { Card, PageHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { formatDate } from '@/lib/format';
import { auditModules, listAudit } from '@/server/services/audit-log';
import { can } from '@/server/auth/permissions';
import type { UserCtx } from '@/server/ctx';
import { AuditExportButton } from './audit-export';
import { A } from '@/components/ui/a';

const entityRef = (type: string, id: string) => `${type}#${id.slice(0, 12)}`;

function JsonDiff({ before, after, labels }: { before: unknown; after: unknown; labels: { before: string; after: string } }) {
  const b = (before ?? {}) as Record<string, unknown>;
  const a = (after ?? {}) as Record<string, unknown>;
  const keys = Array.from(new Set([...Object.keys(b), ...Object.keys(a)])).slice(0, 40);
  if (!keys.length) return null;
  const show = (v: unknown) => (v === undefined ? '—' : typeof v === 'string' ? v : JSON.stringify(v));
  return (
    <table className="w-full text-caption mt-2 border border-border rounded-md overflow-hidden" dir="ltr">
      <thead><tr className="bg-surface-2"><th className="text-start p-1.5 font-semibold" /><th className="text-start p-1.5 font-semibold">{labels.before}</th><th className="text-start p-1.5 font-semibold">{labels.after}</th></tr></thead>
      <tbody>
        {keys.map((k) => (
          <tr key={k} className="border-t border-border align-top">
            <td className="p-1.5 font-mono text-muted">{k}</td>
            <td className="p-1.5 font-mono text-danger break-all">{show(b[k])}</td>
            <td className="p-1.5 font-mono text-success break-all">{show(a[k])}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export async function AuditPage({ ctx, locale, base, sp }: { ctx: UserCtx; locale: string; base: string; sp: Record<string, string | undefined> }) {
  const t = await getTranslations();
  const f = { module: sp.module || undefined, entityId: sp.entityId || undefined, from: sp.from || undefined, to: sp.to || undefined };
  const [page, modules] = await Promise.all([listAudit(ctx, { ...f, cursor: sp.cursor }), auditModules(ctx)]);
  const next = page.nextCursor ? `${base}?${new URLSearchParams({ ...(sp as Record<string, string>), cursor: page.nextCursor })}` : null;
  const ar = locale === 'ar';
  const sel = 'h-10 rounded-md border border-border-strong bg-surface px-3 pe-9 select-chevron appearance-none bg-no-repeat';
  const inp = 'h-10 rounded-md border border-border-strong bg-surface px-3';
  return (
    <>
      <PageHeader title={t('audit.title')} description={t('audit.subtitle')} actions={can(ctx.user, 'audit', 'export') ? <AuditExportButton filter={f} /> : null} />
      <form method="get" className="flex flex-wrap gap-2.5 mb-4">
        <select name="module" defaultValue={f.module ?? ''} aria-label={t('audit.allModules')} className={sel}>
          <option value="">{t('audit.allModules')}</option>
          {modules.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <input name="entityId" defaultValue={f.entityId} placeholder={t('audit.entityId')} aria-label={t('audit.entityId')} dir="ltr" className={`${inp} min-w-52`} />
        <input type="date" name="from" defaultValue={f.from} aria-label={t('common.from')} className={inp} />
        <input type="date" name="to" defaultValue={f.to} aria-label={t('common.to')} className={inp} />
        <button className="h-10 px-4 rounded-md bg-primary-600 text-white font-semibold cursor-pointer">{t('common.apply')}</button>
      </form>
      <Card>
        {page.items.length === 0 ? <EmptyState title={t('audit.empty')} /> : (
          <ul>
            {page.items.map((r) => {
              const p = r.actor?.staffProfile ?? r.actor?.instructorProfile ?? r.actor?.studentProfile;
              const who = p ? (ar ? p.nameAr : p.nameEn) : (r.actor?.email ?? t('audit.system'));
              return (
                <li key={r.id} className="py-3 border-b border-border last:border-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-caption text-muted num">{formatDate(r.createdAt, locale, { dateStyle: 'medium', timeStyle: 'medium' })}</span>
                    <b className="font-semibold">{who}</b>
                    {r.actorRole ? <Chip tone="gray" dot={false}>{t(`roles.${r.actorRole}`)}</Chip> : null}
                    <code dir="ltr" className="text-small bg-primary-50 text-primary-700 rounded px-1.5">{r.module}.{r.action}</code>
                    <span dir="ltr" className="text-caption text-subtle">{entityRef(r.entityType, r.entityId)}</span>
                    {r.impersonatorId ? <Chip tone="danger">{t('audit.impersonated')}</Chip> : null}
                  </div>
                  {r.reason ? <p className="text-small mt-1"><span className="text-muted">{t('audit.col.reason')}:</span> {r.reason}</p> : null}
                  {r.before || r.after ? (
                    <details className="mt-1">
                      <summary className="text-small text-primary-600 cursor-pointer">{t('audit.diff')}</summary>
                      <JsonDiff before={r.before} after={r.after} labels={{ before: t('audit.before'), after: t('audit.after') }} />
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {next ? <div className="flex justify-center mt-4"><Button asChild variant="secondary"><A href={next}>{t('users.loadMore')}</A></Button></div> : null}
      </Card>
    </>
  );
}
