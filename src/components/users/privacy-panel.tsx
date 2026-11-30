'use client';
import * as React from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Download, FileDown, UserX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/input';
import { Dialog, DialogTrigger, Modal } from '@/components/ui/dialog';
import { useAction } from '@/components/forms/use-action';
import { A } from '@/components/ui/a';
import { withBase } from '@/lib/paths';
import { eraseStudentAction, exportStudentDataAction } from '@/app/[locale]/app/privacy-actions';

/** Admin: data-subject export + erasure for one student (PDPL). Both ask for step-up; erasure needs the student code typed. */
export function PrivacyPanel({ studentProfileId, studentCode, anonymized }: { studentProfileId: string; studentCode: string; anonymized: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const ex = useAction(exportStudentDataAction);
  const er = useAction(eraseStudentAction, { successMessage: t('privacy.dsr.erased') });
  const [job, setJob] = React.useState<{ id: string; status: string; progress: number } | null>(null);
  const [open, setOpen] = React.useState(false);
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
  if (anonymized) return <p className="text-muted">{t('privacy.dsr.alreadyErased')}</p>;
  return (
    <div className="flex flex-wrap gap-2.5" data-testid="privacy-panel">
      {job?.status === 'DONE' ? (
        <Button asChild variant="secondary"><A href={`/api/jobs/${job.id}/download`} download><Download />{t('privacy.dsr.download')}</A></Button>
      ) : (
        <Button variant="secondary" disabled={ex.pending || !!job} onClick={async () => {
          const r = await ex.run({ studentProfileId });
          if (r.ok) setJob({ id: r.data.jobId, status: 'QUEUED', progress: 0 });
        }}>
          <FileDown />{job ? t('privacy.dsr.exporting', { progress: job.progress }) : t('privacy.dsr.export')}
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild><Button variant="danger"><UserX />{t('privacy.dsr.erase')}</Button></DialogTrigger>
        <Modal title={t('privacy.dsr.erase')} description={t('privacy.dsr.eraseWarning')} closeLabel={t('common.close')}>
          <form className="flex flex-col gap-4" onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            if ((await er.run({ studentProfileId, reason: String(fd.get('reason') ?? ''), confirmCode: String(fd.get('confirm') ?? '') })).ok) {
              setOpen(false);
              router.refresh();
            }
          }}>
            <Field label={t('common.reason')} htmlFor="dsr-reason" required><Textarea id="dsr-reason" name="reason" required minLength={10} /></Field>
            <Field label={t('privacy.dsr.typeCode', { code: studentCode })} htmlFor="dsr-confirm" required><Input id="dsr-confirm" name="confirm" dir="ltr" required autoComplete="off" /></Field>
            <div className="flex justify-end"><Button type="submit" variant="danger" disabled={er.pending}>{t('privacy.dsr.eraseConfirm')}</Button></div>
          </form>
        </Modal>
      </Dialog>
    </div>
  );
}
