'use client';
import * as React from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Ban, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { useAction, useIdempotencyKey } from '@/components/forms/use-action';
import { decideDiscountAction, followUpAction, recordPaymentAction, transferAction, voidPaymentAction } from '@/app/[locale]/app/ops-actions';

export function RecordPaymentForm({ feePlanId, remaining, installments, receiptBase }: { feePlanId: string; remaining: number; installments: { id: string; label: string }[]; receiptBase: string }) {
  const t = useTranslations();
  const router = useRouter();
  const idem = useIdempotencyKey();
  const [amount, setAmount] = React.useState(remaining / 100);
  const [method, setMethod] = React.useState<'CASH' | 'BANK_TRANSFER' | 'WALLET' | 'CARD_POS' | 'OTHER'>('CASH');
  const [reference, setReference] = React.useState('');
  const [inst, setInst] = React.useState('');
  const { run, pending } = useAction(recordPaymentAction);
  return (
    <form
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await run({ feePlanId, amount: Math.round(amount * 100), method, reference: reference || undefined, installmentId: inst || undefined, idempotencyKey: idem.key });
        if (r.ok) {
          idem.renew();
          window.open(`${receiptBase}/${r.data.receiptId}`, '_blank', 'noopener');
          router.refresh();
        }
      }}
    >
      <Field label={t('reg.amount')} htmlFor={`pa-${feePlanId}`}><Input id={`pa-${feePlanId}`} type="number" min={0.01} step="0.01" max={remaining / 100} value={amount} onChange={(e) => setAmount(Number(e.target.value))} dir="ltr" required /></Field>
      <Field label={t('reg.method')} htmlFor={`pm-${feePlanId}`}>
        <Select id={`pm-${feePlanId}`} value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>{(['CASH', 'BANK_TRANSFER', 'WALLET', 'CARD_POS', 'OTHER'] as const).map((m) => <option key={m} value={m}>{t(`reg.methods.${m}`)}</option>)}</Select>
      </Field>
      <Field label={t('reg.reference')} htmlFor={`pr-${feePlanId}`}><Input id={`pr-${feePlanId}`} value={reference} onChange={(e) => setReference(e.target.value)} dir="ltr" /></Field>
      <Field label={t('pay.installment', { n: '' })} htmlFor={`pi-${feePlanId}`}>
        <Select id={`pi-${feePlanId}`} value={inst} onChange={(e) => setInst(e.target.value)}><option value="">{t('common.all')}</option>{installments.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}</Select>
      </Field>
      <Button type="submit" disabled={pending || amount <= 0}><Plus />{t('pay.record')}</Button>
    </form>
  );
}

export function VoidPaymentButton({ paymentId }: { paymentId: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState('');
  const { run, pending } = useAction(voidPaymentAction, { successMessage: t('pay.voided') });
  if (!open) return <Button size="sm" variant="ghost" className="text-danger" onClick={() => setOpen(true)}><Ban />{t('pay.void')}</Button>;
  return (
    <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if ((await run({ paymentId, reason })).ok) { setOpen(false); router.refresh(); } }}>
      <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('common.reason')} aria-label={t('common.reason')} className="h-8" required minLength={3} />
      <Button size="sm" variant="danger" disabled={pending || reason.trim().length < 3}>{t('common.confirm')}</Button>
    </form>
  );
}

export function DiscountDecision({ feePlanId }: { feePlanId: string }) {
  const t = useTranslations();
  const router = useRouter();
  const { run, pending } = useAction(decideDiscountAction, { successMessage: t('common.saved') });
  return (
    <div className="flex gap-2">
      <Button size="sm" disabled={pending} onClick={async () => (await run({ feePlanId, approve: true })).ok && router.refresh()}>{t('pay.approveDiscount')}</Button>
      <Button size="sm" variant="secondary" disabled={pending} onClick={async () => (await run({ feePlanId, approve: false })).ok && router.refresh()}>{t('pay.rejectDiscount')}</Button>
    </div>
  );
}

export function FollowUpForm({ studentId }: { studentId: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [note, setNote] = React.useState('');
  const { run, pending } = useAction(followUpAction, { successMessage: t('common.saved') });
  return (
    <form className="flex flex-col gap-2" onSubmit={async (e) => { e.preventDefault(); if ((await run({ studentId, note })).ok) { setNote(''); router.refresh(); } }}>
      <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('pay.followUp')} aria-label={t('pay.followUp')} className="min-h-16" />
      <div><Button size="sm" disabled={pending || note.trim().length < 2}>{t('pay.addFollowUp')}</Button></div>
    </form>
  );
}

export function TransferForm({ enrollmentId, groups }: { enrollmentId: string; groups: { id: string; code: string }[] }) {
  const t = useTranslations();
  const router = useRouter();
  const [to, setTo] = React.useState(groups[0]?.id ?? '');
  const [reason, setReason] = React.useState('');
  const { run, pending } = useAction(transferAction, { successMessage: t('file.transferred') });
  if (!groups.length) return null;
  return (
    <form className="flex flex-wrap gap-2 items-end" onSubmit={async (e) => { e.preventDefault(); if ((await run({ enrollmentId, toGroupId: to, reason })).ok) router.refresh(); }}>
      <Select value={to} onChange={(e) => setTo(e.target.value)} aria-label={t('file.transfer')} className="w-44 h-9">{groups.map((g) => <option key={g.id} value={g.id}>{g.code}</option>)}</Select>
      <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('common.reason')} aria-label={t('common.reason')} className="w-48 h-9" />
      <Button size="sm" variant="secondary" disabled={pending || reason.trim().length < 3}>{t('file.transfer')}</Button>
    </form>
  );
}
