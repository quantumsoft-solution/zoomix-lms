'use client';
import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Download, FileDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAction } from '@/components/forms/use-action';
import { exportAuditAction } from '@/app/[locale]/app/system-actions';
import { A } from '@/components/ui/a';
import { withBase } from '@/lib/paths';

export function AuditExportButton({ filter }: { filter: Record<string, string | undefined> }) {
  const t = useTranslations('audit');
  const { run, pending } = useAction(exportAuditAction);
  const [job, setJob] = React.useState<{ id: string; status: string; progress: number } | null>(null);
  React.useEffect(() => {
    if (!job || job.status === 'DONE' || job.status === 'FAILED') return;
    const h = setInterval(async () => {
      const r = await fetch(withBase(`/api/jobs/${job.id}`), { cache: 'no-store' });
      if (r.ok) {
        const j = await r.json();
        setJob({ id: job.id, status: j.status, progress: j.progress });
      }
    }, 1500);
    return () => clearInterval(h);
  }, [job]);
  if (job?.status === 'DONE')
    return (
      <Button asChild variant="secondary">
        <A href={`/api/jobs/${job.id}/download`} download><Download />{t('exportReady')}</A>
      </Button>
    );
  return (
    <Button
      variant="secondary"
      disabled={pending || !!job}
      onClick={async () => {
        const clean = Object.fromEntries(Object.entries(filter).filter(([, v]) => v));
        const r = await run(clean);
        if (r.ok) setJob({ id: r.data.jobId, status: 'QUEUED', progress: 0 });
      }}
    >
      <FileDown />{job ? t('exporting', { progress: job.progress }) : t('export')}
    </Button>
  );
}
