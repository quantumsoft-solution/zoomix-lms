'use client';
/** Recharts implementation — loaded on demand through charts.tsx (docs/13 §5: Recharts is dynamically imported). */
import * as React from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

/** Brand palette via CSS tokens (works in light & dark). */
const SERIES = ['var(--primary-600)', 'var(--accent-500)', 'var(--success)', 'var(--warning)', 'var(--info)'];

const tick = { fill: 'var(--text-muted)', fontSize: 12 };

export function ChartCard({ type, data, x, series, labels, height = 260, rtl }: { type: 'bar' | 'line'; data: Record<string, string | number | null>[]; x: string; series: string[]; labels: Record<string, string>; height?: number; rtl?: boolean }) {
  if (!data.length) return null;
  const common = (
    <>
      <CartesianGrid stroke="var(--border)" vertical={false} />
      <XAxis dataKey={x} tick={tick} reversed={rtl} interval="preserveStartEnd" tickLine={false} axisLine={{ stroke: 'var(--border)' }} />
      <YAxis tick={tick} orientation={rtl ? 'right' : 'left'} tickLine={false} axisLine={false} width={48} />
      <Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, color: 'var(--text)' }} />
      {series.length > 1 ? <Legend formatter={(v) => labels[v] ?? v} /> : null}
    </>
  );
  return (
    <div style={{ width: '100%', height }} dir="ltr">
      <ResponsiveContainer>
        {type === 'bar' ? (
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            {common}
            {series.map((s, i) => <Bar key={s} dataKey={s} name={labels[s] ?? s} fill={SERIES[i % SERIES.length]} radius={[4, 4, 0, 0]} maxBarSize={36} />)}
          </BarChart>
        ) : (
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            {common}
            {series.map((s, i) => <Line key={s} dataKey={s} name={labels[s] ?? s} stroke={SERIES[i % SERIES.length]} strokeWidth={2.5} dot={false} type="monotone" />)}
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

export default ChartCard;
