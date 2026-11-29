import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import { Award, BadgePercent, Check, FileDown, Plus, TriangleAlert, Users, Wallet, Gauge, CalendarClock, ClipboardCheck, FileX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, PageHeader } from '@/components/ui/card';
import { Chip, ModeChip, StatusChip } from '@/components/ui/chip';
import { StatCard } from '@/components/ui/stat-card';
import { Field, Input, PhoneInput, Select } from '@/components/ui/input';
import { DataTable, Who } from '@/components/ui/table';
import { Avatar } from '@/components/ui/avatar';
import { Progress, ProgressRing } from '@/components/ui/progress';
import { EmptyState } from '@/components/ui/empty-state';
import { Stepper } from '@/components/ui/stepper';
import { DevAttendance } from './dev-attendance';
import { A } from '@/components/ui/a';

/**
 * /dev/ui — component gallery to compare with design/preview.html (docs/10 Phase 0). Dev-only.
 * Sample copy here is fixture data, intentionally not translated (lint rule excludes /dev).
 */
export default async function DevUi({ params }: { params: Promise<{ locale: string }> }) {
  if (process.env.NODE_ENV === 'production') notFound();
  const { locale } = await params;
  setRequestLocale(locale);
  const ar = locale === 'ar';
  const groups = [
    { code: 'G-GD1-NC-07', level: 'تصميم جرافيك ١ — المستوى ١', mode: 'IN_PERSON' as const, instr: 'م. كريم فؤاد', occ: '17 / 20', att: '88%', st: 'RUNNING' },
    { code: 'G-UX1-ON-03', level: 'UI/UX — المستوى ١', mode: 'ONLINE' as const, instr: 'عمر خالد', occ: '24 / 25', att: '81%', st: 'RUNNING' },
    { code: 'G-FE2-HE-02', level: 'تطوير الواجهات — المستوى ٢', mode: 'HYBRID' as const, instr: 'م. كريم فؤاد', occ: '7 / 18', att: '74%', st: 'LOW' },
    { code: 'G-DM1-NC-04', level: 'التسويق الرقمي — المستوى ١', mode: 'IN_PERSON' as const, instr: 'سارة حلمي', occ: '16 / 16', att: '92%', st: 'FULL' },
  ];
  const modeLabel = { IN_PERSON: ar ? 'حضوري' : 'In-person', ONLINE: ar ? 'أونلاين' : 'Online', HYBRID: ar ? 'مدمج' : 'Hybrid' };
  return (
    <div className="p-4 md:p-7 max-w-[1440px] mx-auto">
      <PageHeader
        title={ar ? 'صباح الخير، حسام 👋' : 'Good morning, Hossam 👋'}
        description={ar ? 'ملخص أداء الأكاديمية — نوفمبر ٢٠٢٦' : 'Academy performance — November 2026'}
        actions={
          <>
            <Button variant="secondary"><FileDown />{ar ? 'تصدير التقرير' : 'Export report'}</Button>
            <Button><Plus />{ar ? 'فتح مجموعة جديدة' : 'Open new group'}</Button>
          </>
        }
      />

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Wallet} label={ar ? 'المحصّل هذا الشهر' : 'Collected this month'} value="412,500" unit={ar ? 'ج.م' : 'EGP'} delta="12%" foot={ar ? 'من المتوقع 468,000' : 'of 468,000 expected'} />
        <StatCard icon={TriangleAlert} tint="danger" label={ar ? 'أقساط متأخرة' : 'Overdue installments'} value="38,200" unit={ar ? 'ج.م' : 'EGP'} delta={ar ? '15 قسط' : '15 inst.'} deltaDir="down" foot={ar ? '٣ فروع' : '3 branches'} />
        <StatCard icon={Users} tint="online" label={ar ? 'طلاب نشطون' : 'Active students'} value="1,248" delta="86" foot={ar ? 'تسجيل جديد هذا الشهر' : 'new this month'} />
        <StatCard icon={Gauge} tint="warning" label={ar ? 'نسبة إشغال المجموعات' : 'Group occupancy'} value="82%"><Progress value={82} /></StatCard>
      </div>

      <div className="grid gap-4 mt-4 grid-cols-1 xl:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader title={ar ? 'إشغال المجموعات الجارية' : 'Running groups occupancy'} action={<A href="#">{ar ? 'كل المجموعات' : 'All groups'}</A>} />
          <DataTable
            rows={groups}
            rowKey={(g) => g.code}
            columns={[
              { key: 'g', header: ar ? 'المجموعة' : 'Group', primary: true, cell: (g) => <Who name={<bdi dir="ltr">{g.code}</bdi>} sub={g.level} /> },
              { key: 'm', header: ar ? 'النمط' : 'Mode', cell: (g) => <ModeChip mode={g.mode} label={modeLabel[g.mode]} /> },
              { key: 'i', header: ar ? 'المدرب' : 'Instructor', cell: (g) => <Who avatar={<Avatar name={g.instr} size={32} />} name={g.instr} /> },
              { key: 'o', header: ar ? 'الإشغال' : 'Occupancy', cell: (g) => <span className="num">{g.occ}</span> },
              { key: 'a', header: ar ? 'الحضور' : 'Attendance', cell: (g) => <span className="num">{g.att}</span> },
              { key: 's', header: ar ? 'الحالة' : 'Status', cell: (g) => g.st === 'LOW' ? <Chip tone="danger">{ar ? 'إشغال منخفض' : 'Low occupancy'}</Chip> : g.st === 'FULL' ? <Chip tone="warning">{ar ? 'ممتلئة · ٣ انتظار' : 'Full · 3 waiting'}</Chip> : <StatusChip status="RUNNING" label={ar ? 'جارية' : 'Running'} /> },
            ]}
          />
        </Card>
        <Card>
          <CardHeader title={ar ? 'بانتظار موافقتك' : 'Awaiting your approval'} action={<A href="#">{ar ? 'عرض الكل' : 'View all'}</A>} />
          {[
            { icon: Award, tint: 'bg-primary-50 text-primary-600', t: ar ? '٤ شهادات مرشّحة' : '4 nominated certificates', s: ar ? 'رشّحتها د. نهى سمير · منذ يومين' : 'by Dr. Noha · 2 days ago', primary: true },
            { icon: BadgePercent, tint: 'bg-warning-bg text-warning', t: ar ? 'خصم ٢٠٪ — يوسف علي' : '20% discount — Youssef Ali', s: ar ? 'فرع مدينة نصر · أحمد جمال' : 'Nasr City · Ahmed Gamal' },
          ].map((x) => (
            <div key={x.t} className="flex items-center gap-3 p-3 border border-border rounded-[12px] mb-2.5">
              <div className={`size-[38px] rounded-[10px] grid place-items-center ${x.tint}`}><x.icon className="size-5" /></div>
              <div className="flex-1 min-w-0"><b className="block font-semibold">{x.t}</b><span className="text-caption text-muted">{x.s}</span></div>
              <Button size="sm" variant={x.primary ? 'primary' : 'secondary'}>{ar ? 'مراجعة' : 'Review'}</Button>
            </div>
          ))}
          <h3 className="text-h3 font-semibold mt-5 mb-3">{ar ? 'مقارنة الفروع (الإشغال)' : 'Branch comparison (occupancy)'}</h3>
          {[['مدينة نصر', 'Nasr City', 91, 'primary'], ['مصر الجديدة', 'Heliopolis', 78, 'primary'], ['أونلاين', 'Online', 69, 'online']].map(([a, e, v, tone]) => (
            <div key={String(e)} className="mb-3">
              <div className="flex justify-between text-small mb-1"><span>{ar ? a : e}</span><b className="num">{v}%</b></div>
              <Progress value={Number(v)} tone={tone as 'primary' | 'online'} />
            </div>
          ))}
        </Card>
      </div>

      <h2 className="text-h2 font-semibold mt-10 mb-1">{'Design tokens & components — مكوّنات النظام'}</h2>
      <p className="text-muted mb-4">{ar ? 'المرجع البصري: الألوان، الأزرار، الحالات، الحقول، وشاشة تسجيل الحضور.' : 'Visual reference: colors, buttons, states, fields and the attendance screen.'}</p>
      <Card>
        <CardHeader title={ar ? 'الألوان' : 'Colors'} />
        <div className="flex flex-wrap gap-2.5">
          {[['Primary 600', '--primary-600'], ['Primary 100', '--primary-100'], ['Ink 900', '--ink-900'], ['Accent lime', '--accent-500'], ['Online', '--mode-online'], ['Success', '--success'], ['Warning', '--warning'], ['Danger', '--danger'], ['Canvas', '--bg']].map(([n, v]) => (
            <div key={n} className="w-24">
              <div className="h-14 rounded-[12px] border border-border" style={{ background: `var(${v})` }} />
              <b className="block text-caption mt-1.5">{n}</b>
              <small className="text-[11px] text-muted">{v}</small>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-4 mt-4 grid-cols-1 xl:grid-cols-2">
        <Card>
          <CardHeader title={ar ? 'الأزرار والحالات' : 'Buttons & states'} />
          <div className="flex flex-wrap gap-2.5 items-center">
            <Button><Plus />{ar ? 'تسجيل جديد' : 'New registration'}</Button>
            <Button variant="secondary">{ar ? 'إلغاء' : 'Cancel'}</Button>
            <Button variant="ghost">{ar ? 'عرض التفاصيل' : 'View details'}</Button>
            <Button variant="danger">{ar ? 'إلغاء الإيصال' : 'Void receipt'}</Button>
            <span className="bg-ink-900 p-2 rounded-[12px]"><Button variant="accent">{ar ? 'ابدأ الآن' : 'Start now'}</Button></span>
            <Button size="sm">{'sm'}</Button><Button size="lg">{'lg'}</Button>
          </div>
          <div className="flex flex-wrap gap-2 mt-4">
            {['DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'PAID', 'OVERDUE', 'SCHEDULED', 'CANCELLED', 'MAKEUP', 'HELD'].map((s) => <StatusChip key={s} status={s} label={s} />)}
          </div>
          <div className="flex flex-wrap gap-2 mt-3">
            <ModeChip mode="IN_PERSON" label={modeLabel.IN_PERSON} /><ModeChip mode="ONLINE" label={modeLabel.ONLINE} /><ModeChip mode="HYBRID" label={modeLabel.HYBRID} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
            <Field label={ar ? 'رقم الموبايل' : 'Mobile'} help={ar ? 'سيُرسل إليه بيانات الدخول' : 'Login details will be sent here'}><PhoneInput defaultValue="1012345678" /></Field>
            <Field label={ar ? 'قيمة الخصم' : 'Discount'} error={ar ? 'الخصم أكبر من ١٥٪ يحتاج موافقة المدير' : 'Discounts above 15% need manager approval'}><Input aria-invalid defaultValue="25%" /></Field>
            <Field label={ar ? 'الفرع' : 'Branch'}><Select><option>{ar ? 'مدينة نصر' : 'Nasr City'}</option><option>{ar ? 'مصر الجديدة' : 'Heliopolis'}</option></Select></Field>
            <Field label={ar ? 'السبب' : 'Reason'} required><Input placeholder={ar ? 'مطلوب للتدقيق' : 'Required for audit'} /></Field>
          </div>
          <div className="mt-5"><Stepper steps={ar ? ['ملف الطالب', 'البرنامج', 'المجموعة', 'الرسوم'] : ['Student file', 'Program', 'Group', 'Fees']} current={2} /></div>
        </Card>
        <Card><DevAttendance ar={ar} /></Card>
      </div>

      <div className="grid gap-4 mt-4 grid-cols-1 md:grid-cols-3">
        <Card className="flex items-center gap-5"><ProgressRing value={65}><div><b className="text-h2 num">{'65%'}</b><div className="text-caption text-muted">{ar ? 'مدفوع' : 'paid'}</div></div></ProgressRing><div className="text-muted">{ar ? 'حلقة التقدم' : 'Progress ring'}</div></Card>
        <Card className="md:col-span-2"><EmptyState title={ar ? 'لا توجد طلبات بعد' : 'No requests yet'} description={ar ? 'ستظهر هنا طلبات التسجيل من الموقع.' : 'Requests from the public site appear here.'} action={<Button><Plus />{ar ? 'طلب جديد' : 'New request'}</Button>} /></Card>
      </div>

      <h2 className="text-h2 font-semibold mt-10 mb-1">{ar ? 'بوابة الطالب — موبايل' : 'Student portal — mobile'}</h2>
      <div className="flex flex-wrap gap-6 mt-4">
        {[0, 1].map((k) => (
          <div key={k} className="w-[360px] max-w-full rounded-[36px] bg-ink-950 p-3 shadow-lg">
            <div className="bg-bg rounded-[26px] overflow-hidden h-[640px] flex flex-col">
              <div className="bg-ink-900 text-white px-[18px] pt-[22px] pb-[70px]">
                <small className="text-nav-muted">{k === 0 ? (ar ? 'مساء الخير' : 'Good evening') : (ar ? 'المدرب' : 'Instructor')}</small>
                <h4 className="text-lg font-bold mt-0.5">{k === 0 ? (ar ? 'مريم حسن' : 'Mariam Hassan') : (ar ? 'اليوم — الأحد' : 'Today — Sunday')}</h4>
              </div>
              <div className="-mt-14 mx-3.5 bg-surface rounded-[18px] p-4 shadow-lg border border-border">
                <div className="flex justify-between items-center"><small className="text-muted">{ar ? 'المحاضرة القادمة' : 'Next session'}</small><ModeChip mode="IN_PERSON" label={modeLabel.IN_PERSON} /></div>
                <b className="block mt-1">{ar ? 'تصميم جرافيك ١ — المحاضرة ٦' : 'Graphic Design 1 — Session 6'}</b>
                <span className="text-caption text-muted">{ar ? 'الأحد ٦:٠٠ م · مدينة نصر · قاعة ٢' : 'Sun 6:00 PM · Nasr City · Room 2'}</span>
                <div className="flex justify-between items-center mt-2"><b className="text-[22px] text-primary-600 num">{'02:14:30'}</b><Button size="sm" variant="secondary">{ar ? 'الجدول' : 'Schedule'}</Button></div>
              </div>
              <div className="p-3.5 flex flex-col gap-2.5">
                {[[TriangleAlert, 'bg-warning-bg text-warning', ar ? 'اقتربت من حد الغياب' : 'Near absence limit'], [CalendarClock, 'bg-primary-50 text-primary-600', ar ? 'القسط الثاني — 1,575 ج.م' : '2nd installment — EGP 1,575'], [ClipboardCheck, 'bg-success-bg text-success', ar ? 'درجة جديدة معتمدة' : 'New approved grade'], [FileX, 'bg-danger-bg text-danger', ar ? 'محتوى مرفوض' : 'Content rejected']].map(([I, c, t]) => {
                  const Icon = I as typeof Check;
                  return <div key={String(t)} className="bg-surface border border-border rounded-[14px] px-3.5 py-3 flex gap-3 items-center"><div className={`size-9 rounded-[10px] grid place-items-center ${c}`}><Icon className="size-5" /></div><b className="text-small font-semibold">{String(t)}</b></div>;
                })}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
