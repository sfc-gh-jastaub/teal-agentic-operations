'use client';

/**
 * Investigate's top row: the PSI forecast with expected events per day (left) and the haze duration scenarios (right).
 * PSI paths come from CORE.PSI_OUTLOOK (illustrative until a forecast model writes it): its low, most likely and high
 * paths are the three planning cases. Expected events per risk band are the model's (PLAN_OPTIONS); how they spread
 * across the days follows the chosen path a day or two later, and that daily split is illustrative.
 */
import { CHART_THEME } from '@/components/chart-utils';
import { optionsAt } from '@/lib/compute';
import { count, dayFromToday, money } from '@/lib/money';
import type { LeverOption, OutlookPoint, Scenario, Segment } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const SEGMENTS: Segment[] = ['high', 'medium', 'low'];
export const SEG_COLOR: Record<Segment, string> = { high: '#c2410c', medium: '#f59e0b', low: 'var(--chart-axis)' };
/** Share of one Unhealthy day's excess PSI that shows up as events 0-4 days later. */
const LAG = [0, 0.2, 0.45, 0.25, 0.1];
const DAYS = 19;
const PATHS = ['psiLow', 'psi', 'psiHigh'] as const;
type PathKey = (typeof PATHS)[number];

/** The outlook path for each planning case: shortest case → low path, middle → most likely, longest → high. */
function pathFor(values: number[], v: number): PathKey {
  return values.length === 3 ? PATHS[values.indexOf(v)] ?? 'psi' : 'psi';
}

/** Daily weights (sum 1): excess PSI above 100, rising with consecutive Unhealthy days, lagged by LAG. */
function spread(path: (number | undefined)[]): number[] {
  let run = 0;
  const ex = Array.from({ length: DAYS }, (_, t) => {
    const v = path[t] ?? 0;
    run = v > 100 ? run + 1 : 0;
    return v > 100 ? (v - 100) * (1 + 0.05 * run) : 0;
  });
  const w = ex.map((_, t) => LAG.reduce((a, k, i) => a + (t - i >= 0 ? k * ex[t - i] : 0), 0));
  const tot = w.reduce((a, b) => a + b, 0);
  return tot ? w.map((x) => x / tot) : w;
}

type Row = {
  day: number;
  psiLow?: number;
  psi?: number;
  psiHigh?: number;
  sel?: number;
  band?: [number, number];
  high: number;
  medium: number;
  low: number;
  cost: number;
};

export function ForecastImpact({
  scenario,
  levers,
  lever,
  outlook,
}: {
  scenario: Scenario;
  levers: LeverOption[];
  lever: number;
  outlook: OutlookPoint[];
}) {
  const values = [...new Set(levers.filter((l) => l.scenarioId === scenario.scenarioId).map((l) => l.leverValue))].sort((a, b) => a - b);
  const key = pathFor(values, lever);
  const byDay = new Map(outlook.map((o) => [o.dayOffset, o]));
  const path = Array.from({ length: DAYS }, (_, t) => byDay.get(t)?.[key]);
  const w = spread(path);
  const opts = optionsAt(levers, scenario.scenarioId, lever);
  const seg = Object.fromEntries(opts.map((o) => [o.segment, o])) as Partial<Record<Segment, LeverOption>>;
  const rows: Row[] = Array.from({ length: DAYS }, (_, t) => {
    const o = byDay.get(t);
    const r: Row = {
      day: t,
      psiLow: o?.psiLow,
      psi: o?.psi,
      psiHigh: o?.psiHigh,
      sel: o?.[key],
      band: o ? [o.psiLow, o.psiHigh] : undefined,
      high: 0,
      medium: 0,
      low: 0,
      cost: 0,
    };
    for (const s of SEGMENTS) {
      r[s] = +(w[t] * (seg[s]?.eventsBefore ?? 0)).toFixed(1);
      r.cost += w[t] * (seg[s]?.exposureBefore ?? 0);
    }
    return r;
  });
  const others = PATHS.filter((p) => p !== key);
  const events = scenario.eventNoun;
  const tick = (d: number) => (d === 0 ? 'Today' : dayFromToday(d));

  return (
    <div className="flex flex-col">
      <div className="h-[150px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} syncId="haze-outlook" margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
            <ReferenceArea y1={100} y2={250} fill="#c2410c" fillOpacity={0.05} />
            <CartesianGrid stroke={CHART_THEME.grid} vertical={false} />
            <XAxis dataKey="day" hide />
            <YAxis domain={[0, 250]} ticks={[0, 50, 100, 150, 200, 250]} tick={CHART_THEME.tick} axisLine={false} tickLine={false} />
            <ReferenceLine y={100} stroke="#f59e0b" strokeDasharray="4 4" label={{ value: 'Unhealthy', position: 'insideBottomLeft', fill: '#b45309', fontSize: 11, fontWeight: 600 }} />
            <ReferenceLine x={lever} stroke="var(--foreground)" strokeOpacity={0.55} strokeDasharray="2 3" label={{ value: 'Haze clears', position: 'insideTopRight', fill: 'var(--muted-foreground)', fontSize: 11 }} />
            <Tooltip
              content={({ active, payload }) => {
                const r = payload?.[0]?.payload as Row | undefined;
                return active && r?.sel !== undefined ? (
                  <div className="rounded-lg border bg-popover px-3 py-2 text-[12px] shadow-lift">
                    <div className="mb-1 font-semibold">{tick(r.day)}</div>
                    <div>
                      PSI <span className="font-semibold tnum">{r.sel}</span>{' '}
                      <span className="text-muted-foreground tnum">
                        (range {r.psiLow}–{r.psiHigh})
                      </span>
                    </div>
                  </div>
                ) : null;
              }}
            />
            <Area type="monotone" dataKey="band" stroke="none" fill="#f59e0b" fillOpacity={0.16} isAnimationActive={false} />
            {others.map((p) => (
              <Line key={p} type="monotone" dataKey={p} stroke="var(--chart-axis)" strokeOpacity={0.7} strokeWidth={1.5} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
            ))}
            <Line type="monotone" dataKey="sel" stroke="#c2410c" strokeWidth={3} dot={{ r: 2.5, fill: '#c2410c' }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-1 px-1 text-[11.5px] font-medium text-muted-foreground">{events[0].toUpperCase() + events.slice(1)} per day</div>
      <div className="h-[110px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} syncId="haze-outlook" margin={{ top: 6, right: 12, bottom: 0, left: -18 }}>
            <CartesianGrid stroke={CHART_THEME.grid} vertical={false} />
            <XAxis dataKey="day" tickFormatter={tick} interval={2} tick={CHART_THEME.tick} axisLine={false} tickLine={false} />
            <YAxis tick={CHART_THEME.tick} axisLine={false} tickLine={false} allowDecimals={false} />
            <Tooltip
              cursor={{ fill: 'var(--muted)', fillOpacity: 0.5 }}
              content={({ active, payload }) => {
                const r = payload?.[0]?.payload as Row | undefined;
                if (!active || !r) return null;
                const total = r.high + r.medium + r.low;
                return (
                  <div className="rounded-lg border bg-popover px-3 py-2 text-[12px] shadow-lift">
                    <div className="mb-1 font-semibold">{tick(r.day)}</div>
                    <div>
                      Expected {events} <span className="font-semibold tnum">{count(total)}</span> · {money(r.cost)}
                    </div>
                    {SEGMENTS.map((s) => (
                      <div key={s} className="flex items-center gap-2 text-muted-foreground">
                        <span className="h-2 w-2 rounded-sm" style={{ background: SEG_COLOR[s] }} />
                        {seg[s]?.segmentLabel}
                        <span className="ml-auto pl-4 tnum text-foreground">{r[s].toFixed(r[s] < 10 ? 1 : 0)}</span>
                      </div>
                    ))}
                  </div>
                );
              }}
            />
            {SEGMENTS.map((s, i) => (
              <Bar key={s} dataKey={s} stackId="events" fill={SEG_COLOR[s]} radius={i === SEGMENTS.length - 1 ? [2, 2, 0, 0] : 0} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11.5px] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="h-[3px] w-4 rounded-full bg-[#c2410c]" /> PSI · planning case
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0 w-4 border-t-2 border-dashed border-[var(--chart-axis)]" /> Other cases
        </span>
        {SEGMENTS.map((s) => (
          <span key={s} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: SEG_COLOR[s] }} /> {seg[s]?.segmentLabel}
          </span>
        ))}
      </div>
      <p className="mt-1 text-center text-[11px] text-muted-foreground">
        Segment totals from the risk model · PSI paths and daily split illustrative
      </p>
    </div>
  );
}

/** When expected events peak for the chosen case, and how many that day. */
export function forecastPeak(scenario: Scenario, levers: LeverOption[], lever: number, outlook: OutlookPoint[]): { date: string; events: number } {
  const values = [...new Set(levers.filter((l) => l.scenarioId === scenario.scenarioId).map((l) => l.leverValue))].sort((a, b) => a - b);
  const byDay = new Map(outlook.map((o) => [o.dayOffset, o]));
  const w = spread(Array.from({ length: DAYS }, (_, t) => byDay.get(t)?.[pathFor(values, lever)]));
  const peak = w.indexOf(Math.max(...w));
  const total = optionsAt(levers, scenario.scenarioId, lever).reduce((a, o) => a + o.eventsBefore, 0);
  return { date: dayFromToday(peak), events: w[peak] * total };
}

/** One card per planning case: whole-book cost, events, and how many past hazes it covers. */
export function HazeCall({
  scenario,
  levers,
  lever,
  onPick,
  hazePast,
}: {
  scenario: Scenario;
  levers: LeverOption[];
  lever: number;
  onPick: (v: number) => void;
  hazePast?: number[];
}) {
  const values = [...new Set(levers.filter((l) => l.scenarioId === scenario.scenarioId).map((l) => l.leverValue))].sort((a, b) => a - b);
  return (
    <div className="flex flex-1 flex-col gap-2">
      {values.map((v) => {
        const opts = optionsAt(levers, scenario.scenarioId, v);
        const cost = opts.reduce((a, o) => a + o.exposureBefore, 0);
        const events = opts.reduce((a, o) => a + o.eventsBefore, 0);
        const on = v === lever;
        const covered = hazePast?.filter((d) => d <= v).length ?? 0;
        return (
          <button
            key={v}
            type="button"
            aria-pressed={on}
            onClick={() => onPick(v)}
            className={cn(
              'flex flex-1 flex-col justify-center rounded-xl border px-3.5 py-1.5 text-left transition hover:shadow-card',
              on ? 'border-2 border-primary bg-accent/50 px-[13px] py-[5px]' : 'bg-card',
            )}
          >
            <span className="flex items-start justify-between gap-3">
              <span>
                <span className="block font-display text-[18px] font-semibold leading-tight">{opts[0]?.leverLabel}</span>
                <span className="block text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{opts[0]?.leverNote}</span>
              </span>
              <span className="text-right">
                <span className="block font-display text-[18px] font-bold leading-tight tnum text-critical">{money(cost)}</span>
                <span className="block text-[11.5px] text-muted-foreground tnum">
                  {count(events)} {scenario.eventNoun}
                </span>
              </span>
            </span>
            {hazePast?.length ? (
              <span className="mt-1 flex items-center gap-2 text-[11.5px] text-muted-foreground">
                <span className="shrink-0">Past hazes covered</span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
                  <span className="block h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${(covered / hazePast.length) * 100}%` }} />
                </span>
                <span className="shrink-0 tnum">
                  {covered} of {hazePast.length}
                </span>
              </span>
            ) : null}
          </button>
        );
      })}

    </div>
  );
}
