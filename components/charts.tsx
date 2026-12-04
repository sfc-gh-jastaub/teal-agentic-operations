'use client';

import { CHART_THEME, niceTicks } from '@/components/chart-utils';
import { hourLabel } from '@/lib/money';
import type { PsiPoint, TrendPoint } from '@/lib/types';
import { useId, useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

/** 12-point sparkline with a soft fill. Tone colours the line by meaning. */
export function Sparkline({ values, tone }: { values: number[]; tone: 'good' | 'bad' | 'neutral' }) {
  const id = useId().replace(/:/g, '');
  const w = 120;
  const h = 36;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 4 - ((v - min) / span) * (h - 8)] as const);
  const line = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ');
  const color = tone === 'good' ? 'var(--success)' : tone === 'bad' ? 'var(--critical)' : 'var(--chart-2)';
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-9 w-[120px]" aria-hidden="true">
      <defs>
        <linearGradient id={`sp-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.25" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${w},${h} L0,${h} Z`} fill={`url(#sp-${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={pts.at(-1)![0]} cy={pts.at(-1)![1]} r="2.8" fill={color} />
    </svg>
  );
}

const FOCUS = ['West', 'Central'];
const REGION_COLOR: Record<string, string> = { West: '#ea580c', Central: '#f59e0b' };

interface Row {
  h: number;
  [region: string]: number;
}

function PsiTooltip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: number }) {
  if (!active || !payload?.length || label === undefined) return null;
  const sorted = [...payload].sort((a, b) => b.value - a.value);
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-[12px] shadow-lift">
      <div className="mb-1 font-semibold">
        {label === 0 ? 'Now' : label > 0 ? `+${label}h · ${hourLabel(label)}` : `${label}h · ${hourLabel(label)}`}
      </div>
      {sorted.map((p) => (
        <div key={p.name} className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-sm" style={{ background: p.color }} />
          <span className="text-muted-foreground">{p.name}</span>
          <span className="ml-auto pl-4 font-semibold tnum">{p.value}</span>
        </div>
      ))}
    </div>
  );
}

/** 24 hours back and 24 ahead, with the official bands shaded and "now" marked. */
export function PsiChart({ psi }: { psi: PsiPoint[] }) {
  const { rows, regions } = useMemo(() => {
    const regions = [...new Set(psi.map((p) => p.region))];
    const byHour = new Map<number, Row>();
    for (const p of psi) {
      const row = byHour.get(p.hourOffset) ?? { h: p.hourOffset };
      row[p.region] = p.psi;
      byHour.set(p.hourOffset, row);
    }
    return { rows: [...byHour.values()].sort((a, b) => a.h - b.h), regions };
  }, [psi]);

  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
        <ReferenceArea y1={0} y2={50} fill="var(--success)" fillOpacity={0.05} />
        <ReferenceArea y1={50} y2={100} fill="var(--chart-1)" fillOpacity={0.06} />
        <ReferenceArea y1={100} y2={200} fill="#f59e0b" fillOpacity={0.09} />
        <ReferenceArea x1={0} x2={24} fill="var(--ink-2)" fillOpacity={0.035} />
        <CartesianGrid stroke={CHART_THEME.grid} vertical={false} />
        <XAxis
          dataKey="h"
          type="number"
          domain={[-24, 24]}
          ticks={[-24, -12, 0, 12, 24]}
          tickFormatter={(h: number) => (h === 0 ? 'Now' : h > 0 ? `+${h}h` : `${h}h`)}
          tick={CHART_THEME.tick}
          axisLine={false}
          tickLine={false}
        />
        <YAxis domain={[0, 200]} ticks={[0, 50, 100, 150, 200]} tick={CHART_THEME.tick} axisLine={false} tickLine={false} />
        <ReferenceLine y={100} stroke="#f59e0b" strokeDasharray="4 4" label={{ value: 'Unhealthy', position: 'insideTopLeft', fill: '#b45309', fontSize: 11, fontWeight: 600 }} />
        <ReferenceLine x={0} stroke="var(--foreground)" strokeOpacity={0.5} />
        <Tooltip content={<PsiTooltip />} />
        {regions
          .filter((r) => !FOCUS.includes(r))
          .map((r) => (
            <Line key={r} dataKey={r} name={r} stroke="var(--chart-axis)" strokeOpacity={0.45} strokeWidth={1.4} dot={false} isAnimationActive={false} />
          ))}
        {FOCUS.filter((r) => regions.includes(r)).map((r) => (
          <Line key={r} dataKey={r} name={r} stroke={REGION_COLOR[r]} strokeWidth={2.6} dot={false} isAnimationActive={false} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Headline metric vs budget, last 90 days, with the most recent two weeks highlighted. */
export function TrendChart({ data, actualLabel }: { data: TrendPoint[]; actualLabel: string }) {
  const id = useId().replace(/:/g, '');
  const values = data.flatMap((d) => [d.actual, d.budget]);
  const ticks = niceTicks(Math.min(...values) * 0.96, Math.max(...values) * 1.02, 5);
  const recent = data.at(-14)?.date;
  const fmtDate = (d: string) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString('en-SG', { day: 'numeric', month: 'short', timeZone: 'UTC' });

  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -6 }}>
        <defs>
          <linearGradient id={`tr-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--chart-1)" stopOpacity={0.32} />
            <stop offset="1" stopColor="var(--chart-1)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={CHART_THEME.grid} vertical={false} />
        {recent && <ReferenceArea x1={recent} x2={data.at(-1)!.date} fill="#f59e0b" fillOpacity={0.08} />}
        <XAxis dataKey="date" tickFormatter={fmtDate} tick={CHART_THEME.tick} axisLine={false} tickLine={false} minTickGap={48} />
        <YAxis domain={[ticks[0], ticks.at(-1)!]} ticks={ticks} tick={CHART_THEME.tick} axisLine={false} tickLine={false} width={48} />
        <Tooltip
          content={({ active, payload, label }) =>
            active && payload?.length ? (
              <div className="rounded-lg border bg-popover px-3 py-2 text-[12px] shadow-lift">
                <div className="mb-1 font-semibold">{fmtDate(String(label))}</div>
                {payload.map((p) => (
                  <div key={String(p.dataKey)} className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-sm" style={{ background: String(p.color) }} />
                    <span className="text-muted-foreground">{p.name}</span>
                    <span className="ml-auto pl-4 font-semibold tnum">S${Number(p.value).toFixed(0)}k</span>
                  </div>
                ))}
              </div>
            ) : null
          }
        />
        <Area type="monotone" dataKey="actual" name={actualLabel} stroke="var(--chart-1)" strokeWidth={2.2} fill={`url(#tr-${id})`} isAnimationActive={false} />
        <Area type="monotone" dataKey="budget" name="Budget" stroke="var(--chart-2)" strokeWidth={1.6} strokeDasharray="5 4" fill="none" isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
