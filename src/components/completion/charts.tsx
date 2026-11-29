'use client';
import dynamic from 'next/dynamic';

type ChartProps = { type: 'bar' | 'line'; data: Record<string, string | number | null>[]; x: string; series: string[]; labels: Record<string, string>; height?: number; rtl?: boolean };

const ChartImpl = dynamic(() => import('./chart-impl'), { ssr: false, loading: () => <div className="w-full h-[260px] rounded-md bg-surface-2 animate-pulse" aria-hidden /> });

/** Bar/line chart card body; Recharts loads only when a chart is rendered. */
export function ChartCard(props: ChartProps) {
  if (!props.data.length) return null;
  return <ChartImpl {...props} />;
}

/** Semi-circle gauge for a 0–100 score. */
export function Gauge({ value, label, tone }: { value: number | null; label: string; tone: 'success' | 'primary' | 'warning' | 'danger' }) {
  const v = Math.max(0, Math.min(100, value ?? 0));
  const r = 70;
  const c = Math.PI * r;
  return (
    <div className="flex flex-col items-center" role="img" aria-label={`${label}: ${value ?? '—'}`}>
      <svg viewBox="0 0 180 100" className="w-48 h-auto">
        <path d="M20 90 A70 70 0 0 1 160 90" fill="none" stroke="var(--border)" strokeWidth="14" strokeLinecap="round" />
        <path d="M20 90 A70 70 0 0 1 160 90" fill="none" stroke={`var(--${tone === 'primary' ? 'primary-600' : tone})`} strokeWidth="14" strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} />
        <text x="90" y="82" textAnchor="middle" className="num" style={{ fontSize: 30, fontWeight: 700, fill: 'var(--text)' }}>{value === null ? '—' : Math.round(v)}</text>
      </svg>
      <span className="text-small font-semibold">{label}</span>
    </div>
  );
}
