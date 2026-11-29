'use client';
import * as React from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Chip } from '@/components/ui/chip';
import { useAction } from '@/components/forms/use-action';
import {
  deleteLevelAction,
  saveBriefAction,
  saveLevelAction,
  savePrerequisitesAction,
  saveSessionPlansAction,
} from '@/app/[locale]/app/programs-actions';

type Component = { key: string; nameAr: string; nameEn: string; type: 'ASSIGNMENTS' | 'EXAMS' | 'FINAL_PROJECT' | 'ATTENDANCE' | 'PARTICIPATION'; weight: number };
type Plan = { id?: string; titleAr: string; titleEn: string; durationMinutes: number };
type Criterion = { nameAr: string; nameEn: string; maxScore: number; weight: number };

export interface LevelData {
  id: string;
  programId: string;
  order: number;
  nameAr: string;
  nameEn: string;
  price: number;
  defaultCapacity: number;
  isActive: boolean;
  durationWeeks: number;
  sessionsCount: number;
  minAttendancePercent: number;
  minFinalGradePercent: number;
  requiresFinalProject: boolean;
  absenceLimitPercent: number | null;
  gradeScheme: Component[];
  sessionPlans: Plan[];
  prerequisites: { requiredLevelId: string; allowPlacementTestBypass: boolean }[];
  brief: { titleAr: string; titleEn: string; description: string; deadlineOffsetDays: number; rubric: { name: string; passPercent: number | null; criteria: Criterion[] } } | null;
  groupsCount: number;
}

const TYPES = ['ASSIGNMENTS', 'EXAMS', 'FINAL_PROJECT', 'ATTENDANCE', 'PARTICIPATION'] as const;

export function LevelEditor({ level, allLevels, commercial }: { level: LevelData; allLevels: { id: string; label: string }[]; commercial: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const ok = t('programs.saved');
  const lv = useAction(saveLevelAction, { successMessage: ok });
  const del = useAction(deleteLevelAction);
  const sp = useAction(saveSessionPlansAction, { successMessage: ok });
  const pr = useAction(savePrerequisitesAction, { successMessage: ok });
  const br = useAction(saveBriefAction, { successMessage: ok });

  const [scheme, setScheme] = React.useState<Component[]>(level.gradeScheme);
  const [plans, setPlans] = React.useState<Plan[]>(level.sessionPlans);
  const [prereqs, setPrereqs] = React.useState(level.prerequisites);
  const [criteria, setCriteria] = React.useState<Criterion[]>(level.brief?.rubric.criteria ?? [{ nameAr: '', nameEn: '', maxScore: 100, weight: 100 }]);
  const schemeTotal = scheme.reduce((s, c) => s + (Number(c.weight) || 0), 0);
  const critTotal = criteria.reduce((s, c) => s + (Number(c.weight) || 0), 0);
  const refresh = (r: { ok: boolean }) => r.ok && router.refresh();
  const num = (fd: FormData, k: string) => (fd.get(k) === '' || fd.get(k) == null ? undefined : Number(fd.get(k)));

  return (
    <Tabs defaultValue="general">
      <TabsList>
        <TabsTrigger value="general">{t('programs.tabs.general')}</TabsTrigger>
        <TabsTrigger value="academic">{t('programs.tabs.academic')}</TabsTrigger>
        <TabsTrigger value="plans">{t('programs.tabs.plans')}</TabsTrigger>
        <TabsTrigger value="project">{t('programs.tabs.project')}</TabsTrigger>
        <TabsTrigger value="prereq">{t('programs.tabs.prereq')}</TabsTrigger>
      </TabsList>

      <TabsContent value="general">
        <form
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            refresh(
              await lv.run({
                id: level.id,
                programId: level.programId,
                nameAr: String(fd.get('nameAr')),
                nameEn: String(fd.get('nameEn')),
                durationWeeks: num(fd, 'durationWeeks'),
                ...(commercial
                  ? { price: Math.round((num(fd, 'price') ?? 0) * 100), defaultCapacity: num(fd, 'defaultCapacity'), isActive: fd.get('isActive') === 'on' }
                  : {}),
              }),
            );
          }}
        >
          <Field label={t('common.nameAr')} htmlFor={`na-${level.id}`}><Input id={`na-${level.id}`} name="nameAr" defaultValue={level.nameAr} /></Field>
          <Field label={t('common.nameEn')} htmlFor={`ne-${level.id}`}><Input id={`ne-${level.id}`} name="nameEn" defaultValue={level.nameEn} dir="ltr" /></Field>
          <Field label={t('programs.level.durationWeeks')} htmlFor={`dw-${level.id}`}><Input id={`dw-${level.id}`} name="durationWeeks" type="number" min={1} defaultValue={level.durationWeeks} /></Field>
          <Field label={t('programs.level.price')} htmlFor={`pr-${level.id}`}><Input id={`pr-${level.id}`} name="price" type="number" min={0} step="0.01" defaultValue={level.price / 100} disabled={!commercial} dir="ltr" /></Field>
          <Field label={t('programs.level.capacity')} htmlFor={`cp-${level.id}`}><Input id={`cp-${level.id}`} name="defaultCapacity" type="number" min={1} defaultValue={level.defaultCapacity} disabled={!commercial} /></Field>
          <label className="flex items-center gap-2 h-10 self-end"><input type="checkbox" name="isActive" defaultChecked={level.isActive} disabled={!commercial} className="size-4 accent-[var(--primary-600)]" />{t('common.active')}</label>
          <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap justify-between gap-3">
            {commercial ? (
              <Button
                type="button"
                variant="danger"
                size="sm"
                disabled={del.pending || level.groupsCount > 0}
                title={level.groupsCount > 0 ? t('errors.levelHasGroups') : undefined}
                onClick={async () => refresh(await del.run({ id: level.id }))}
              >
                <Trash2 />{t('programs.deleteLevel')}
              </Button>
            ) : <span />}
            <Button type="submit" disabled={lv.pending}>{t('common.save')}</Button>
          </div>
        </form>
      </TabsContent>

      <TabsContent value="academic">
        <form
          className="flex flex-col gap-5"
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            refresh(
              await lv.run({
                id: level.id,
                programId: level.programId,
                minAttendancePercent: num(fd, 'minAtt'),
                minFinalGradePercent: num(fd, 'minGrade'),
                absenceLimitPercent: fd.get('absLimit') === '' ? null : num(fd, 'absLimit'),
                requiresFinalProject: fd.get('reqFp') === 'on',
                gradeScheme: scheme.map((c) => ({ ...c, weight: Number(c.weight) })),
              }),
            );
          }}
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label={t('programs.level.minAttendance')} htmlFor={`ma-${level.id}`}><Input id={`ma-${level.id}`} name="minAtt" type="number" min={0} max={100} defaultValue={level.minAttendancePercent} /></Field>
            <Field label={t('programs.level.minGrade')} htmlFor={`mg-${level.id}`}><Input id={`mg-${level.id}`} name="minGrade" type="number" min={0} max={100} defaultValue={level.minFinalGradePercent} /></Field>
            <Field label={t('programs.level.absenceLimit')} htmlFor={`al-${level.id}`}><Input id={`al-${level.id}`} name="absLimit" type="number" min={0} max={100} defaultValue={level.absenceLimitPercent ?? ''} /></Field>
          </div>
          <label className="flex items-center gap-2"><input type="checkbox" name="reqFp" defaultChecked={level.requiresFinalProject} className="size-4 accent-[var(--primary-600)]" />{t('programs.level.requiresProject')}</label>
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-h3 font-semibold">{t('programs.scheme.title')}</h4>
              <Chip tone={schemeTotal === 100 ? 'success' : 'danger'}>{t('programs.scheme.total', { total: schemeTotal })}</Chip>
            </div>
            <div className="flex flex-col gap-2">
              {scheme.map((c, i) => (
                <div key={i} className="grid gap-2 grid-cols-2 sm:grid-cols-[1fr_1fr_1fr_1fr_90px_40px] items-end">
                  <Input aria-label={t('programs.scheme.key')} value={c.key} dir="ltr" onChange={(e) => setScheme((s) => s.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))} />
                  <Input aria-label={t('common.nameAr')} value={c.nameAr} onChange={(e) => setScheme((s) => s.map((x, j) => (j === i ? { ...x, nameAr: e.target.value } : x)))} />
                  <Input aria-label={t('common.nameEn')} value={c.nameEn} dir="ltr" onChange={(e) => setScheme((s) => s.map((x, j) => (j === i ? { ...x, nameEn: e.target.value } : x)))} />
                  <Select aria-label={t('programs.scheme.type')} value={c.type} onChange={(e) => setScheme((s) => s.map((x, j) => (j === i ? { ...x, type: e.target.value as Component['type'] } : x)))}>
                    {TYPES.map((ty) => <option key={ty} value={ty}>{t(`programs.scheme.types.${ty}`)}</option>)}
                  </Select>
                  <Input aria-label={t('programs.scheme.weight')} type="number" min={0} max={100} value={c.weight} onChange={(e) => setScheme((s) => s.map((x, j) => (j === i ? { ...x, weight: Number(e.target.value) } : x)))} />
                  <Button type="button" size="icon" variant="ghost" aria-label={t('programs.plans.remove')} onClick={() => setScheme((s) => s.filter((_, j) => j !== i))}><Trash2 /></Button>
                </div>
              ))}
            </div>
            <Button type="button" size="sm" variant="secondary" className="mt-2" onClick={() => setScheme((s) => [...s, { key: `comp${s.length + 1}`, nameAr: '', nameEn: '', type: 'PARTICIPATION', weight: 0 }])}><Plus />{t('programs.scheme.add')}</Button>
          </div>
          <div className="flex justify-end"><Button type="submit" disabled={lv.pending || schemeTotal !== 100}>{t('common.save')}</Button></div>
        </form>
      </TabsContent>

      <TabsContent value="plans">
        <ol className="flex flex-col gap-2">
          {plans.map((p, i) => (
            <li key={p.id ?? `new-${i}`} className="grid gap-2 grid-cols-[32px_1fr] sm:grid-cols-[32px_1fr_1fr_100px_40px] items-center">
              <span className="text-muted num text-center">{i + 1}</span>
              <Input aria-label={t('programs.plans.titleAr')} value={p.titleAr} onChange={(e) => setPlans((s) => s.map((x, j) => (j === i ? { ...x, titleAr: e.target.value } : x)))} />
              <Input aria-label={t('programs.plans.titleEn')} value={p.titleEn} dir="ltr" onChange={(e) => setPlans((s) => s.map((x, j) => (j === i ? { ...x, titleEn: e.target.value } : x)))} />
              <Input aria-label={t('programs.plans.minutes')} type="number" min={15} value={p.durationMinutes} onChange={(e) => setPlans((s) => s.map((x, j) => (j === i ? { ...x, durationMinutes: Number(e.target.value) } : x)))} />
              <Button type="button" size="icon" variant="ghost" aria-label={t('programs.plans.remove')} onClick={() => setPlans((s) => s.filter((_, j) => j !== i))}><Trash2 /></Button>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap justify-between gap-3 mt-3">
          <Button type="button" size="sm" variant="secondary" onClick={() => setPlans((s) => [...s, { titleAr: '', titleEn: '', durationMinutes: 120 }])}><Plus />{t('programs.plans.add')}</Button>
          <Button disabled={sp.pending || plans.length === 0} onClick={async () => refresh(await sp.run({ levelId: level.id, plans }))}>{t('common.save')}</Button>
        </div>
      </TabsContent>

      <TabsContent value="project">
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            refresh(
              await br.run({
                levelId: level.id,
                titleAr: String(fd.get('titleAr')),
                titleEn: String(fd.get('titleEn')),
                description: String(fd.get('description')),
                deadlineOffsetDays: Number(fd.get('deadline')),
                rubric: { name: String(fd.get('rubricName')), passPercent: fd.get('pass') === '' ? null : Number(fd.get('pass')), criteria },
              }),
            );
          }}
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={`${t('programs.project.title')} — ${t('common.nameAr')}`} htmlFor={`bt-${level.id}`}><Input id={`bt-${level.id}`} name="titleAr" defaultValue={level.brief?.titleAr} required /></Field>
            <Field label={`${t('programs.project.title')} — ${t('common.nameEn')}`} htmlFor={`be-${level.id}`}><Input id={`be-${level.id}`} name="titleEn" defaultValue={level.brief?.titleEn} dir="ltr" required /></Field>
          </div>
          <Field label={t('programs.project.description')} htmlFor={`bd-${level.id}`}><Textarea id={`bd-${level.id}`} name="description" defaultValue={level.brief?.description} required /></Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label={t('programs.project.deadline')} htmlFor={`bo-${level.id}`}><Input id={`bo-${level.id}`} name="deadline" type="number" min={0} defaultValue={level.brief?.deadlineOffsetDays ?? 14} /></Field>
            <Field label={t('programs.project.rubricName')} htmlFor={`rn-${level.id}`}><Input id={`rn-${level.id}`} name="rubricName" defaultValue={level.brief?.rubric.name ?? 'Rubric'} required /></Field>
            <Field label={t('programs.project.passPercent')} htmlFor={`rp-${level.id}`}><Input id={`rp-${level.id}`} name="pass" type="number" min={0} max={100} defaultValue={level.brief?.rubric.passPercent ?? ''} /></Field>
          </div>
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-h3 font-semibold">{t('programs.project.rubric')}</h4>
              <Chip tone={critTotal === 100 ? 'success' : 'danger'}>{t('programs.scheme.total', { total: critTotal })}</Chip>
            </div>
            {criteria.map((c, i) => (
              <div key={i} className="grid gap-2 grid-cols-2 sm:grid-cols-[1fr_1fr_100px_90px_40px] mb-2">
                <Input aria-label={`${t('programs.project.criterion')} — ${t('common.nameAr')}`} value={c.nameAr} onChange={(e) => setCriteria((s) => s.map((x, j) => (j === i ? { ...x, nameAr: e.target.value } : x)))} />
                <Input aria-label={`${t('programs.project.criterion')} — ${t('common.nameEn')}`} value={c.nameEn} dir="ltr" onChange={(e) => setCriteria((s) => s.map((x, j) => (j === i ? { ...x, nameEn: e.target.value } : x)))} />
                <Input aria-label={t('programs.project.maxScore')} type="number" min={1} value={c.maxScore} onChange={(e) => setCriteria((s) => s.map((x, j) => (j === i ? { ...x, maxScore: Number(e.target.value) } : x)))} />
                <Input aria-label={t('programs.scheme.weight')} type="number" min={0} max={100} value={c.weight} onChange={(e) => setCriteria((s) => s.map((x, j) => (j === i ? { ...x, weight: Number(e.target.value) } : x)))} />
                <Button type="button" size="icon" variant="ghost" aria-label={t('programs.plans.remove')} onClick={() => setCriteria((s) => s.filter((_, j) => j !== i))}><Trash2 /></Button>
              </div>
            ))}
            <Button type="button" size="sm" variant="secondary" onClick={() => setCriteria((s) => [...s, { nameAr: '', nameEn: '', maxScore: 10, weight: 0 }])}><Plus />{t('programs.scheme.add')}</Button>
          </div>
          <div className="flex justify-end"><Button type="submit" disabled={br.pending || critTotal !== 100}>{t('common.save')}</Button></div>
        </form>
      </TabsContent>

      <TabsContent value="prereq">
        <div className="flex flex-col gap-2">
          {prereqs.length === 0 ? <p className="text-muted">{t('programs.prereq.none')}</p> : null}
          {prereqs.map((p, i) => (
            <div key={i} className="flex flex-wrap items-center gap-3">
              <Select aria-label={t('programs.tabs.prereq')} value={p.requiredLevelId} className="max-w-sm" onChange={(e) => setPrereqs((s) => s.map((x, j) => (j === i ? { ...x, requiredLevelId: e.target.value } : x)))}>
                {allLevels.filter((l) => l.id !== level.id).map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
              </Select>
              <label className="flex items-center gap-2"><input type="checkbox" checked={p.allowPlacementTestBypass} onChange={(e) => setPrereqs((s) => s.map((x, j) => (j === i ? { ...x, allowPlacementTestBypass: e.target.checked } : x)))} className="size-4 accent-[var(--primary-600)]" />{t('programs.prereq.bypass')}</label>
              <Button type="button" size="icon" variant="ghost" aria-label={t('programs.plans.remove')} onClick={() => setPrereqs((s) => s.filter((_, j) => j !== i))}><Trash2 /></Button>
            </div>
          ))}
          <div className="flex flex-wrap justify-between gap-3 mt-2">
            <Button type="button" size="sm" variant="secondary" disabled={allLevels.length < 2} onClick={() => setPrereqs((s) => [...s, { requiredLevelId: allLevels.find((l) => l.id !== level.id)!.id, allowPlacementTestBypass: true }])}><Plus />{t('programs.prereq.add')}</Button>
            <Button disabled={pr.pending} onClick={async () => refresh(await pr.run({ levelId: level.id, items: prereqs }))}>{t('common.save')}</Button>
          </div>
        </div>
      </TabsContent>
    </Tabs>
  );
}
