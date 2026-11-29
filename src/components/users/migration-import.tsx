'use client';
import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Download, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { DataTable } from '@/components/ui/table';
import { useAction } from '@/components/forms/use-action';
import { confirmMigrationAction, validateMigrationAction } from '@/app/[locale]/app/migration-actions';
import { A } from '@/components/ui/a';
import { withBase } from '@/lib/paths';

type Err = { row: number; field: string; code: string };
type Job = { status: string; progress: number; result?: { created?: number; failed?: { row: number; code: string }[]; createdRows?: { row: number; ref: string }[] } };

/** Validate → confirm → job progress for one migration kind (same flow as the M1 user import). */
export function MigrationImport({ kind }: { kind: 'groups' | 'balances' }) {
  const t = useTranslations();
  const v = useAction(validateMigrationAction);
  const c = useAction(confirmMigrationAction);
  const [res, setRes] = React.useState<{ jobId: string; total: number; valid: number; errors: Err[] } | null>(null);
  const [job, setJob] = React.useState<Job | null>(null);
  const fileId = `file-${kind}`;

  React.useEffect(() => {
    if (!job || job.status === 'DONE' || job.status === 'FAILED' || !res) return;
    const id = setInterval(async () => {
      const r = await fetch(withBase(`/api/jobs/${res.jobId}`), { cache: 'no-store' });
      if (r.ok) setJob(await r.json());
    }, 1500);
    return () => clearInterval(id);
  }, [job, res]);

  const errors: Err[] = [...(res?.errors ?? []), ...(job?.result?.failed ?? []).map((f) => ({ row: f.row, field: '—', code: f.code }))];
  return (
    <div className="flex flex-col gap-4">
      <div>
        <Button asChild variant="secondary" size="sm"><A href={`/api/migration/template?kind=${kind}`} download><Download />{t('users.import.template')}</A></Button>
      </div>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const file = new FormData(e.currentTarget).get('file');
          if (!(file instanceof File)) return;
          setJob(null);
          const r = await v.run({ kind, file });
          if (r.ok) setRes(r.data);
        }}
      >
        <Field label={t('users.import.file')} htmlFor={fileId} className="flex-1 min-w-56">
          <input id={fileId} name="file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required className="h-10 max-w-full file:me-3 file:h-10 file:px-3 file:border-0 file:bg-primary-50 file:text-primary-700 file:font-semibold file:rounded-md" />
        </Field>
        <Button type="submit" disabled={v.pending}><Upload />{t('users.import.validate')}</Button>
      </form>
      {res ? (
        <div className="flex flex-col gap-3" data-testid={`migration-${kind}-result`}>
          <p className="font-semibold">{t('users.import.summary', { total: res.total, valid: res.valid, errors: res.errors.length })}</p>
          {errors.length ? (
            <DataTable
              dense
              rows={errors}
              rowKey={(e) => `${e.row}-${e.field}-${e.code}`}
              columns={[
                { key: 'row', header: t('users.import.row'), primary: true, cell: (e) => <span className="num">{e.row}</span> },
                { key: 'field', header: t('users.import.field'), cell: (e) => <code dir="ltr">{e.field}</code> },
                { key: 'code', header: t('users.import.problem'), cell: (e) => (t.has(`users.import.codes.${e.code}`) ? t(`users.import.codes.${e.code}`) : t('users.import.codes.invalid')) },
              ]}
            />
          ) : null}
          {job ? (
            <div className="flex flex-col gap-2">
              <p className="font-medium">{job.status === 'DONE' ? t('migration.done', { created: job.result?.created ?? 0, failed: job.result?.failed?.length ?? 0 }) : t('users.import.running', { progress: job.progress })}</p>
              <Progress value={job.status === 'DONE' ? 100 : job.progress} tone={job.status === 'DONE' ? 'success' : 'primary'} />
              {job.status === 'DONE' && kind === 'groups' && job.result?.createdRows?.length ? (
                <p className="text-small text-muted">
                  {t('migration.createdRefs')}: <bdi dir="ltr" className="num">{job.result.createdRows.map((r) => `${r.row}→${r.ref}`).join(' · ')}</bdi>
                </p>
              ) : null}
            </div>
          ) : res.valid > 0 ? (
            <div>
              <Button
                disabled={c.pending}
                onClick={async () => {
                  const r = await c.run({ kind, jobId: res.jobId });
                  if (r.ok) setJob({ status: 'QUEUED', progress: 0 });
                }}
              >
                {t('users.import.confirm', { valid: res.valid })}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
