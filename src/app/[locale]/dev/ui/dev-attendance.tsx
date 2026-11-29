'use client';
import * as React from 'react';
import { CheckCheck } from 'lucide-react';
import { AttendanceSegment, type AttStatus } from '@/components/attendance/attendance-marker';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { ModeChip } from '@/components/ui/chip';

export function DevAttendance({ ar }: { ar: boolean }) {
  const labels = ar ? { PRESENT: 'حاضر', ABSENT: 'غائب', LATE: 'متأخر', EXCUSED: 'بعذر' } : { PRESENT: 'Present', ABSENT: 'Absent', LATE: 'Late', EXCUSED: 'Excused' };
  const [rows, setRows] = React.useState<{ n: string; s: AttStatus; online?: boolean; sub: string }[]>([
    { n: ar ? 'مريم حسن' : 'Mariam Hassan', s: 'PRESENT', sub: ar ? 'غياب ٢ من ٣ مسموح' : '2 of 3 absences used' },
    { n: ar ? 'يوسف علي' : 'Youssef Ali', s: 'ABSENT', sub: ar ? 'حضور ١٠٠٪' : '100% attendance' },
    { n: ar ? 'نور الدين محمد' : 'Nour El-Din Mohamed', s: 'LATE', online: true, sub: '' },
  ]);
  return (
    <>
      <div className="flex items-center justify-between mb-3 gap-3">
        <h3 className="text-h3 font-semibold">{ar ? 'تسجيل الحضور · G-GD1-NC-07 · المحاضرة ٥' : 'Attendance · G-GD1-NC-07 · Session 5'}</h3>
        <Button size="sm" variant="secondary" onClick={() => setRows((r) => r.map((x) => ({ ...x, s: 'PRESENT' })))}><CheckCheck />{ar ? 'الكل حاضر' : 'All present'}</Button>
      </div>
      {rows.map((r, i) => (
        <div key={r.n} className="flex flex-wrap items-center gap-3 py-2.5 border-b border-border">
          <div className="flex items-center gap-2.5 flex-1 min-w-40">
            <Avatar name={r.n} />
            <div><b className="block font-semibold">{r.n}</b>{r.online ? <ModeChip mode="ONLINE" label={ar ? 'أونلاين' : 'Online'} /> : <span className="text-caption text-muted">{r.sub}</span>}</div>
          </div>
          <AttendanceSegment name={r.n} value={r.s} labels={labels} onChange={(s) => setRows((x) => x.map((y, j) => (j === i ? { ...y, s } : y)))} />
        </div>
      ))}
      <div className="flex items-center justify-between mt-4">
        <span className="text-caption text-muted">{ar ? '١٧ حاضر · ١ غائب · ١ متأخر' : '17 present · 1 absent · 1 late'}</span>
        <Button>{ar ? 'حفظ الحضور' : 'Save attendance'}</Button>
      </div>
    </>
  );
}
