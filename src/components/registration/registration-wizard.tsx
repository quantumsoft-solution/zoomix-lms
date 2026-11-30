'use client';
import * as React from 'react';
import { isMinor } from '@/lib/privacy';
import { useLocale, useTranslations } from 'next-intl';
import { CheckCircle2, Printer, Search, UserPlus, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip, ModeChip } from '@/components/ui/chip';
import { Field, Input, PhoneInput, Select } from '@/components/ui/input';
import { Stepper } from '@/components/ui/stepper';
import { A } from '@/components/ui/a';
import { useAction, useIdempotencyKey } from '@/components/forms/use-action';
import { findDuplicatesAction, placementAction, registerAction } from '@/app/[locale]/app/ops-actions';
import { discountAmount, discountPercent, splitInstallments } from '@/server/finance/money';
import { formatDate, formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

type Level = { id: string; label: string; price: number };
type Program = { id: string; label: string; levels: Level[] };
type Group = {
  id: string; code: string; deliveryMode: 'IN_PERSON' | 'ONLINE' | 'HYBRID'; capacity: number; seatsLeft: number; waiting: number; startDate: string; status: string;
  schedulePattern: { weekday: number; startTime: string; endTime: string }[]; branchAr: string; branchEn: string; instructorAr: string | null; instructorEn: string | null;
};
type Prereq = { ok: boolean; missing: { label: string; placementAllowed: boolean }[] };
type Existing = { studentId?: string; studentCode?: string; nameAr?: string; nameEn?: string; sameBranch: boolean };

export function RegistrationWizard({
  programs,
  maxDiscount,
  canOverride,
  base,
  prefill,
}: {
  programs: Program[];
  maxDiscount: number;
  canOverride: boolean;
  base: string;
  prefill?: { requestId: string; name: string; phone: string; email?: string | null; programId?: string };
}) {
  const t = useTranslations();
  const locale = useLocale();
  const ar = locale === 'ar';
  const idem = useIdempotencyKey();
  const reg = useAction(registerAction);
  const pl = useAction(placementAction);
  const dup = useAction(findDuplicatesAction);
  const [step, setStep] = React.useState(0);
  const [started] = React.useState(() => Date.now());
  const [elapsed, setElapsed] = React.useState(0);
  React.useEffect(() => {
    const h = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(h);
  }, [started]);

  // step 1
  const [mode, setMode] = React.useState<'new' | 'existing'>('new');
  const [student, setStudent] = React.useState({ nameAr: prefill?.name ?? '', nameEn: '', phone: prefill?.phone?.replace(/^0/, '') ?? '', email: prefill?.email ?? '', birthDate: '', gender: '', nationalId: '', guardianName: '', guardianPhone: '', source: 'walk-in' });
  const [existing, setExisting] = React.useState<Existing | null>(null);
  const [dups, setDups] = React.useState<Existing[]>([]);
  const [search, setSearch] = React.useState('');
  // step 2
  const [programId, setProgramId] = React.useState(prefill?.programId ?? programs[0]?.id ?? '');
  const program = programs.find((p) => p.id === programId);
  const [levelId, setLevelId] = React.useState(program?.levels[0]?.id ?? '');
  const level = program?.levels.find((l) => l.id === levelId);
  const [groups, setGroups] = React.useState<Group[]>([]);
  const [prereq, setPrereq] = React.useState<Prereq | null>(null);
  const [overrideReason, setOverrideReason] = React.useState('');
  // step 3
  const [groupId, setGroupId] = React.useState<string>('');
  const [waitlist, setWaitlist] = React.useState(false);
  const [online, setOnline] = React.useState(false);
  // step 4
  const [planType, setPlanType] = React.useState<'FULL' | 'INSTALLMENTS'>('INSTALLMENTS');
  const [count, setCount] = React.useState(3);
  const [dType, setDType] = React.useState<'NONE' | 'PERCENT' | 'FIXED'>('NONE');
  const [dValue, setDValue] = React.useState(0);
  const [dReason, setDReason] = React.useState('');
  const [payNow, setPayNow] = React.useState(true);
  const [amount, setAmount] = React.useState(0);
  const [method, setMethod] = React.useState<'CASH' | 'BANK_TRANSFER' | 'WALLET' | 'CARD_POS' | 'OTHER'>('CASH');
  const [reference, setReference] = React.useState('');
  const [result, setResult] = React.useState<null | { waitlisted: boolean; position?: number; receiptId?: string | null; receiptNumber?: string | null; studentId: string; groupCode?: string; discountPending?: boolean }>(null);

  const price = level?.price ?? 0;
  const dMinor = dType === 'FIXED' ? Math.round(dValue * 100) : dValue;
  const pct = discountPercent(price, dType, dMinor);
  const needsApproval = pct > maxDiscount;
  const net = price - discountAmount(price, dType, dMinor);
  const billable = needsApproval ? price : net;
  const plan = splitInstallments(billable, planType === 'FULL' ? 1 : count, new Date());
  React.useEffect(() => setAmount(plan[0].amount / 100), [plan[0].amount]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadGroups = async (lid: string) => {
    const r = await pl.run({ levelId: lid, studentId: existing?.studentId });
    if (r.ok) {
      setGroups(r.data.groups);
      setPrereq(r.data.prerequisites);
    }
  };
  React.useEffect(() => {
    if (levelId) void loadGroups(levelId);
  }, [levelId, existing?.studentId]); // eslint-disable-line react-hooks/exhaustive-deps

  const checkDup = async (q: { phone?: string; email?: string }) => {
    if (!q.phone && !q.email) return;
    const phone = q.phone ? `0${q.phone.replace(/^0/, '')}` : undefined;
    const r = await dup.run({ phone, email: q.email });
    if (r.ok) setDups(r.data);
  };

  const minor = student.birthDate ? isMinor(new Date(`${student.birthDate}T00:00:00Z`)) : false;
  const [consent, setConsent] = React.useState(false);
  const studentValid = mode === 'existing' ? !!existing?.studentId : student.nameAr.trim().length > 1 && student.nameEn.trim().length > 1 && (student.phone.trim().length >= 10 || student.email.includes('@')) && consent && (!minor || student.guardianName.trim().length > 1);
  const groupValid = waitlist || !!groupId;
  const prereqOk = !prereq || prereq.ok || (canOverride && overrideReason.trim().length >= 3);
  const steps = [t('reg.steps.student'), t('reg.steps.program'), t('reg.steps.group'), t('reg.steps.fees')];
  const mm = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`;

  const submit = async () => {
    const r = await reg.run({
      idempotencyKey: idem.key,
      locale: locale as 'ar' | 'en',
      studentId: mode === 'existing' ? existing?.studentId : undefined,
      student:
        mode === 'new'
          ? ({
              role: 'STUDENT', nameAr: student.nameAr, nameEn: student.nameEn, phone: student.phone, email: student.email, birthDate: student.birthDate || undefined,
              gender: (student.gender || undefined) as never, nationalId: student.nationalId, guardianName: student.guardianName || undefined, guardianPhone: student.guardianPhone, source: student.source, branchId: undefined, consentBy: consent ? (minor ? 'GUARDIAN' : 'SELF') : undefined,
            } as never)
          : undefined,
      levelId,
      prerequisiteOverride: prereq && !prereq.ok && overrideReason ? { reason: overrideReason } : undefined,
      groupId: groupId || undefined,
      waitlist,
      attendanceMode: online ? 'ONLINE' : 'IN_PERSON',
      planType,
      installmentsCount: planType === 'FULL' ? 1 : count,
      discountType: dType,
      discountValue: dMinor,
      discountReason: dReason || undefined,
      firstPayment: payNow && !waitlist && amount > 0 ? { amount: Math.round(amount * 100), method, reference: reference || undefined } : undefined,
      requestId: prefill?.requestId,
    });
    if (r.ok) {
      const d = r.data as Record<string, unknown>;
      setResult({
        waitlisted: Boolean(d.waitlisted),
        position: d.position as number | undefined,
        receiptId: (d.receipt as { receiptId?: string } | null)?.receiptId ?? null,
        receiptNumber: (d.receipt as { receiptNumber?: string } | null)?.receiptNumber ?? null,
        studentId: d.studentId as string,
        groupCode: d.groupCode as string | undefined,
        discountPending: d.discountPending as boolean | undefined,
      });
    }
  };

  if (result)
    return (
      <Card className="flex flex-col items-center text-center gap-3 py-10">
        <CheckCircle2 className="size-14 text-success" strokeWidth={1.5} />
        <h2 className="text-h2 font-semibold">{result.waitlisted ? t('reg.doneWaitlist', { position: result.position ?? 1 }) : t('reg.done')}</h2>
        {result.groupCode ? <bdi dir="ltr" className="font-semibold">{result.groupCode}</bdi> : null}
        {result.discountPending ? <Chip tone="warning">{t('pay.discountPending')}</Chip> : null}
        <p className="text-muted">{t('reg.loginSent')}</p>
        <p className="text-caption text-subtle num">{t('reg.timer', { time: mm })}</p>
        <div className="flex flex-wrap justify-center gap-2.5 mt-2">
          {result.receiptId ? <Button asChild><A href={`${base}/receipts/${result.receiptId}`} target="_blank"><Printer />{t('reg.printReceipt')}</A></Button> : null}
          <Button asChild variant="secondary"><A href={`${base}/students/${result.studentId}`}>{t('reg.openFile')}</A></Button>
          <Button variant="ghost" onClick={() => window.location.reload()}><UserPlus />{t('reg.registerAnother')}</Button>
        </div>
      </Card>
    );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Stepper steps={steps} current={step} />
        <span className="text-caption text-muted num">{t('reg.timer', { time: mm })}</span>
      </div>

      <Card>
        {step === 0 ? (
          <div className="flex flex-col gap-4">
            <div className="flex gap-2">
              <Button variant={mode === 'new' ? 'primary' : 'secondary'} size="sm" onClick={() => setMode('new')}><UserPlus />{t('reg.newStudent')}</Button>
              <Button variant={mode === 'existing' ? 'primary' : 'secondary'} size="sm" onClick={() => setMode('existing')}><Users />{t('reg.existing')}</Button>
            </div>
            {mode === 'existing' ? (
              <div className="flex flex-col gap-3">
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void checkDup(search.includes('@') ? { email: search } : { phone: search }); }}>
                  <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('reg.searchExisting')} dir="ltr" aria-label={t('reg.searchExisting')} />
                  <Button type="submit" variant="secondary" aria-label={t('common.search')}><Search /></Button>
                </form>
                {dups.map((d) => (
                  <button key={d.studentId} type="button" onClick={() => setExisting(d)} className={cn('text-start border rounded-[12px] p-3 cursor-pointer', existing?.studentId === d.studentId ? 'border-primary-600 bg-primary-50' : 'border-border')}>
                    <b>{ar ? d.nameAr : d.nameEn}</b> <bdi dir="ltr" className="text-caption text-muted">{d.studentCode}</bdi>
                  </button>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label={t('common.nameAr')} htmlFor="r-ar" required><Input id="r-ar" value={student.nameAr} onChange={(e) => setStudent({ ...student, nameAr: e.target.value })} /></Field>
                <Field label={t('common.nameEn')} htmlFor="r-en" required><Input id="r-en" dir="ltr" value={student.nameEn} onChange={(e) => setStudent({ ...student, nameEn: e.target.value })} /></Field>
                <Field label={t('common.phone')} htmlFor="r-phone" required><PhoneInput id="r-phone" value={student.phone} onChange={(e) => setStudent({ ...student, phone: e.target.value })} onBlur={() => checkDup({ phone: student.phone })} /></Field>
                <Field label={t('common.email')} htmlFor="r-email"><Input id="r-email" type="email" dir="ltr" value={student.email} onChange={(e) => setStudent({ ...student, email: e.target.value })} onBlur={() => checkDup({ email: student.email })} /></Field>
                <Field label={t('users.form.birthDate')} htmlFor="r-birth"><Input id="r-birth" type="date" value={student.birthDate} onChange={(e) => setStudent({ ...student, birthDate: e.target.value })} /></Field>
                <Field label={t('users.form.gender')} htmlFor="r-gender">
                  <Select id="r-gender" value={student.gender} onChange={(e) => setStudent({ ...student, gender: e.target.value })}><option value="">{t('common.none')}</option><option value="M">{t('users.form.male')}</option><option value="F">{t('users.form.female')}</option></Select>
                </Field>
                <Field label={t('users.form.nationalId')} htmlFor="r-nid" help={t('common.optional')}><Input id="r-nid" dir="ltr" inputMode="numeric" maxLength={14} value={student.nationalId} onChange={(e) => setStudent({ ...student, nationalId: e.target.value })} /></Field>
                <Field label={t('users.form.source')} htmlFor="r-src">
                  <Select id="r-src" value={student.source} onChange={(e) => setStudent({ ...student, source: e.target.value })}>{['walk-in', 'facebook', 'instagram', 'referral', 'website', 'other'].map((s) => <option key={s} value={s}>{t(`users.sources.${s}`)}</option>)}</Select>
                </Field>
                <Field label={t('users.form.guardianName')} htmlFor="r-gn"><Input id="r-gn" value={student.guardianName} onChange={(e) => setStudent({ ...student, guardianName: e.target.value })} /></Field>
                <Field label={t('users.form.guardianPhone')} htmlFor="r-gp"><PhoneInput id="r-gp" value={student.guardianPhone} onChange={(e) => setStudent({ ...student, guardianPhone: e.target.value })} /></Field>
                <label className="sm:col-span-2 flex items-start gap-2 text-small" data-testid="reg-consent">
                  <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="size-4 mt-0.5 accent-[var(--primary-600)]" />
                  <span>
                    {minor ? t('privacy.consentGuardian') : t('privacy.consentStaff')}{' '}
                    <A href={`/${locale}/privacy`} target="_blank" className="text-primary-600 font-medium">{t('privacy.readNotice')}</A>
                  </span>
                </label>
                {dups.length ? (
                  <div className="sm:col-span-2 bg-warning-bg text-warning rounded-[12px] p-3 flex flex-wrap items-center gap-3">
                    <span className="flex-1">{t('reg.duplicateFound', { name: (ar ? dups[0].nameAr : dups[0].nameEn) ?? '', code: dups[0].studentCode ?? '' })}</span>
                    <Button size="sm" variant="secondary" onClick={() => { setMode('existing'); setExisting(dups[0]); }}>{t('reg.openExisting')}</Button>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        ) : null}

        {step === 1 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('reg.program')} htmlFor="r-prog">
              <Select id="r-prog" value={programId} onChange={(e) => { setProgramId(e.target.value); const p = programs.find((x) => x.id === e.target.value); setLevelId(p?.levels[0]?.id ?? ''); setGroupId(''); }}>
                {programs.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </Select>
            </Field>
            <Field label={t('reg.level')} htmlFor="r-level" help={level ? t('reg.price', { price: formatMoney(level.price, locale) }) : undefined}>
              <Select id="r-level" value={levelId} onChange={(e) => { setLevelId(e.target.value); setGroupId(''); }}>
                {program?.levels.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
              </Select>
            </Field>
            {prereq && !prereq.ok ? (
              <div className="sm:col-span-2 bg-danger-bg rounded-[12px] p-3 flex flex-col gap-2">
                <p className="text-danger font-medium">{t('reg.prereqMissing', { levels: prereq.missing.map((m) => m.label).join('، ') })}</p>
                {canOverride ? <Field label={t('reg.prereqOverride')} htmlFor="r-ov"><Input id="r-ov" value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} placeholder={t('common.reasonPlaceholder')} /></Field> : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {step === 2 ? (
          <div className="flex flex-col gap-3">
            {groups.length === 0 ? <p className="text-muted">{t('reg.noGroups')}</p> : null}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {groups.map((g) => {
                const full = g.seatsLeft === 0;
                return (
                  <button
                    key={g.id}
                    type="button"
                    disabled={full && !waitlist}
                    onClick={() => { setGroupId(g.id); setWaitlist(full); }}
                    className={cn('text-start border rounded-[14px] p-3.5 flex flex-col gap-1.5 cursor-pointer disabled:cursor-not-allowed', groupId === g.id ? 'border-primary-600 ring-[3px] ring-primary-100' : 'border-border hover:border-primary-200')}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <bdi dir="ltr" className="font-bold">{g.code}</bdi>
                      <ModeChip mode={g.deliveryMode} label={t(`mode.${g.deliveryMode}`)} />
                    </div>
                    <span className="text-small text-muted">{ar ? g.branchAr : g.branchEn} · {(ar ? g.instructorAr : g.instructorEn) ?? t('groups.noInstructor')}</span>
                    <span className="text-small">{g.schedulePattern.map((p) => `${t(`groups.weekdays.${p.weekday}`)} ${p.startTime}`).join(' · ')}</span>
                    <div className="flex items-center justify-between">
                      <span className="text-caption text-muted">{formatDate(g.startDate, locale)}</span>
                      {full ? <Chip tone="danger">{t('reg.full')}{g.waiting ? ` · ${t('groups.waiting', { count: g.waiting })}` : ''}</Chip> : <Chip tone={g.seatsLeft <= 3 ? 'warning' : 'success'}>{t('reg.seatsLeft', { count: g.seatsLeft })}</Chip>}
                    </div>
                  </button>
                );
              })}
            </div>
            {groups.some((g) => g.seatsLeft === 0) || groups.length === 0 ? (
              <label className="flex items-center gap-2"><input type="checkbox" checked={waitlist} onChange={(e) => setWaitlist(e.target.checked)} className="size-4 accent-[var(--primary-600)]" />{t('reg.waitlist')}</label>
            ) : null}
            {groups.find((g) => g.id === groupId)?.deliveryMode === 'HYBRID' ? (
              <label className="flex items-center gap-2"><input type="checkbox" checked={online} onChange={(e) => setOnline(e.target.checked)} className="size-4 accent-[var(--primary-600)]" />{t('reg.attendOnline')}</label>
            ) : null}
          </div>
        ) : null}

        {step === 3 ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="flex flex-col gap-4">
              <Field label={t('reg.plan')} htmlFor="r-plan">
                <Select id="r-plan" value={planType} onChange={(e) => setPlanType(e.target.value as typeof planType)}><option value="FULL">{t('reg.full_payment')}</option><option value="INSTALLMENTS">{t('reg.installments')}</option></Select>
              </Field>
              {planType === 'INSTALLMENTS' ? <Field label={t('reg.installmentsCount')} htmlFor="r-count"><Input id="r-count" type="number" min={2} max={12} value={count} onChange={(e) => setCount(Math.max(1, Math.min(12, Number(e.target.value) || 1)))} /></Field> : null}
              <Field label={t('reg.discount')} htmlFor="r-dtype">
                <Select id="r-dtype" value={dType} onChange={(e) => setDType(e.target.value as typeof dType)}><option value="NONE">{t('reg.discountNone')}</option><option value="PERCENT">{t('reg.discountPercent')}</option><option value="FIXED">{t('reg.discountFixed')}</option></Select>
              </Field>
              {dType !== 'NONE' ? (
                <>
                  <Field label={t('reg.discountValue')} htmlFor="r-dval" error={needsApproval ? t('reg.discountNeedsApproval', { max: maxDiscount }) : undefined}>
                    <Input id="r-dval" type="number" min={0} value={dValue} onChange={(e) => setDValue(Number(e.target.value))} aria-invalid={needsApproval} />
                  </Field>
                  <Field label={t('reg.discountReason')} htmlFor="r-dreason" required><Input id="r-dreason" value={dReason} onChange={(e) => setDReason(e.target.value)} /></Field>
                </>
              ) : null}
            </div>
            <div className="flex flex-col gap-3">
              <div className="bg-surface-2 border border-border rounded-[12px] p-4">
                <div className="flex justify-between"><span className="text-muted">{t('pay.total')}</span><b className="num">{formatMoney(price, locale)}</b></div>
                <div className="flex justify-between"><span className="text-muted">{t('reg.net')}</span><b className="num text-primary-600">{formatMoney(net, locale)}</b></div>
                <h4 className="text-small font-semibold mt-3 mb-1">{t('reg.schedule')}</h4>
                <ul className="text-small">
                  {plan.map((i) => <li key={i.number} className="flex justify-between py-0.5"><span>{t('pay.installment', { n: i.number })} · {formatDate(i.dueDate, locale)}</span><span className="num">{formatMoney(i.amount, locale)}</span></li>)}
                </ul>
              </div>
              {!waitlist ? (
                <>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={payNow} onChange={(e) => setPayNow(e.target.checked)} className="size-4 accent-[var(--primary-600)]" />{t('reg.firstPayment')}</label>
                  {payNow ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field label={t('reg.amount')} htmlFor="r-amount"><Input id="r-amount" type="number" min={1} step="0.01" value={amount} onChange={(e) => setAmount(Number(e.target.value))} dir="ltr" /></Field>
                      <Field label={t('reg.method')} htmlFor="r-method">
                        <Select id="r-method" value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>{(['CASH', 'BANK_TRANSFER', 'WALLET', 'CARD_POS', 'OTHER'] as const).map((m) => <option key={m} value={m}>{t(`reg.methods.${m}`)}</option>)}</Select>
                      </Field>
                      {method !== 'CASH' ? <Field label={t('reg.reference')} htmlFor="r-ref" className="sm:col-span-2"><Input id="r-ref" dir="ltr" value={reference} onChange={(e) => setReference(e.target.value)} /></Field> : null}
                    </div>
                  ) : null}
                </>
              ) : null}
            </div>
          </div>
        ) : null}
      </Card>

      <div className="flex justify-between gap-3">
        <Button variant="secondary" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>{t('common.previous')}</Button>
        {step < 3 ? (
          <Button disabled={(step === 0 && !studentValid) || (step === 1 && (!levelId || !prereqOk)) || (step === 2 && !groupValid)} onClick={() => setStep((s) => s + 1)}>{t('common.next')}</Button>
        ) : (
          <Button disabled={reg.pending || (dType !== 'NONE' && !dReason.trim())} onClick={submit}>{t('reg.submit')}</Button>
        )}
      </div>
    </div>
  );
}
