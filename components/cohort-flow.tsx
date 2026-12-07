'use client';

/**
 * The Investigate page's second row: where the cost sits (share of people vs share of the cost, by risk band) and
 * the inputs that move the score, ranked, from the model's Shapley explanations (TEAL_OPS.ML.RISK_DRIVERS).
 * Every number is from the bundle: PLAN_OPTIONS (model scores × fixed segment cut-offs) and DRIVERS.
 */
import { leverValues, optionsAt, pct } from '@/lib/compute';
import { count, money } from '@/lib/money';
import type { IndustryId, LeverOption, ModelCard, RiskDriver, Scenario, Segment } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Cpu } from 'lucide-react';

/** What the haze model's score means, in the business's words. */
const MEANING: Record<IndustryId, { population: string; chance: string; cost: string; costShort: string }> = {
  insurance: { population: 'health policyholders', chance: 'chance of a haze-related hospital admission', cost: 'expected claims', costShort: 'Claims' },
  automotive: { population: 'service customers', chance: 'chance of booking a cabin-filter or air-con job', cost: 'service revenue at stake', costShort: 'Revenue' },
  energy: { population: 'stations', chance: 'chance of running out of masks', cost: 'sales at stake', costShort: 'Sales' },
};

const COLOR: Record<Segment, string> = {
  high: 'bg-[#c2410c]',
  medium: 'bg-[#f59e0b]',
  low: 'bg-[var(--chart-axis)]',
};

function useFlowData(industry: IndustryId, scenario: Scenario, levers: LeverOption[], lever: number) {
  const meaning = MEANING[industry];
  const opts = optionsAt(levers, scenario.scenarioId, lever);
  const total = opts.reduce((a, o) => a + o.units, 0);
  return { meaning, opts, total };
}

/** The inputs that move the score, and the model behind it. */
export function ModelInputsPanel({
  industry,
  scenario,
  levers,
  lever,
  model,
  drivers,
}: {
  industry: IndustryId;
  scenario: Scenario;
  levers: LeverOption[];
  lever: number;
  model?: ModelCard | null;
  drivers?: RiskDriver[];
}) {
  const { meaning, opts, total } = useFlowData(industry, scenario, levers, lever);
  const scoredAt = opts[0]?.scoredAt
    ? new Date(opts[0].scoredAt).toLocaleString('en-SG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Singapore' })
    : undefined;
  return (
    <div className="flex h-full flex-col gap-4">
      <ModelInputs scenario={scenario} lever={lever} drivers={drivers} />
      <p className="mt-auto flex items-start gap-2 rounded-lg bg-muted/60 px-3.5 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
        <Cpu className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
        <span>
          Risk model (XGBoost, Snowflake Model Registry) scores all {count(total)} {meaning.population} for their {meaning.chance} at{' '}
          {leverValues(levers, scenario.scenarioId).join(', ')} days{scoredAt ? `, ${scoredAt} SGT` : ''}.
        </span>
      </p>
    </div>
  );
}

/* ---------- Where the cost sits: share of people vs share of the cost, by risk band ---------- */

export function CostConcentration({
  industry,
  scenario,
  levers,
  lever,
}: {
  industry: IndustryId;
  scenario: Scenario;
  levers: LeverOption[];
  lever: number;
}) {
  const { meaning, opts, total } = useFlowData(industry, scenario, levers, lever);
  const cost = opts.reduce((a, o) => a + o.exposureBefore, 0);
  const events = opts.reduce((a, o) => a + o.eventsBefore, 0);
  // Average score across the book, weighted by band size (events are not always one per person, e.g. stock-out days).
  const meanP = total ? opts.reduce((a, o) => a + (o.meanP ?? 0) * o.units, 0) / total : 0;
  const high = opts.find((o) => o.segment === 'high');
  const share = (n: number, of: number) => (of ? n / of : 0);
  const pctText = (v: number) => `${Math.round(v * 100)}%`;
  const bars = [
    { label: 'People', value: (o: LeverOption) => share(o.units, total) },
    { label: meaning.costShort, value: (o: LeverOption) => share(o.exposureBefore, cost) },
  ];
  return (
    <div className="flex flex-col gap-3">
      {high && (
        <div className="flex items-baseline gap-5">
          <span className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">High risk</span>
          <span>
            <span className="font-display text-[22px] font-bold tnum text-critical">{pctText(share(high.units, total))}</span>{' '}
            <span className="text-[12.5px] text-muted-foreground">of {meaning.population}</span>
          </span>
          <span>
            <span className="font-display text-[22px] font-bold tnum text-critical">{pctText(share(high.exposureBefore, cost))}</span>{' '}
            <span className="text-[12.5px] text-muted-foreground">of {meaning.cost}</span>
          </span>
        </div>
      )}
      <div className="flex flex-col gap-2">
        {bars.map((b) => (
          <div key={b.label} className="grid grid-cols-[64px_1fr] items-center gap-3 text-[12.5px]">
            <span className="font-medium text-muted-foreground">{b.label}</span>
            <div className="flex h-7 overflow-hidden rounded-md">
              {opts.map((o) => {
                const v = b.value(o);
                return (
                  <div
                    key={o.segment}
                    className={cn('flex items-center justify-center text-[11.5px] font-semibold text-white transition-[width] duration-500', COLOR[o.segment])}
                    style={{ width: `${v * 100}%` }}
                    title={`${o.segmentLabel}: ${pctText(v)}`}
                  >
                    {v >= 0.08 ? pctText(v) : ''}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <table className="w-full text-[12.5px]">
        <thead>
          <tr className="text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
            <th className="py-1 text-left font-semibold">Risk</th>
            <th className="py-1 pl-3 text-right font-semibold">{scenario.unitNoun}</th>
            <th className="py-1 pl-3 text-right font-semibold">Avg chance</th>
            <th className="py-1 pl-3 text-right font-semibold">{scenario.eventNoun}</th>
            <th className="py-1 pl-3 text-right font-semibold">{meaning.costShort}</th>
          </tr>
        </thead>
        <tbody className="tnum">
          {opts.map((o) => (
            <tr key={o.segment} className="border-t">
              <td className="py-1.5">
                <span className={cn('mr-2 inline-block h-2 w-2 rounded-sm', COLOR[o.segment])} />
                {o.segmentLabel}
              </td>
              <td className="py-1.5 pl-3 text-right">{count(o.units)}</td>
              <td className="py-1.5 pl-3 text-right">{o.meanP !== undefined ? pct(o.meanP) : '–'}</td>
              <td className="py-1.5 pl-3 text-right">{count(o.eventsBefore)}</td>
              <td className="py-1.5 pl-3 text-right">{money(o.exposureBefore)}</td>
            </tr>
          ))}
          <tr className="border-t font-semibold">
            <td className="py-1.5">Whole book</td>
            <td className="py-1.5 pl-3 text-right">{count(total)}</td>
            <td className="py-1.5 pl-3 text-right">{pct(meanP)}</td>
            <td className="py-1.5 pl-3 text-right">{count(events)}</td>
            <td className="py-1.5 pl-3 text-right">{money(cost)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/* ---------- What moves the score: the model's own explanations ---------- */

function ModelInputs({ scenario, lever, drivers }: { scenario: Scenario; lever: number; drivers?: RiskDriver[] }) {
  // Haze length is a model input too, but it is chosen in Plan, so the list shows only the entity's own inputs.
  const here = (drivers ?? [])
    .filter((d) => d.scenarioId === scenario.scenarioId && d.lever === lever && d.feature !== 'LEVER')
    .sort((a, b) => b.share - a.share);
  if (!here.length) {
    return <div className="grid h-full place-items-center rounded-lg bg-muted/50 p-6 text-center text-[12.5px] text-muted-foreground">Run sql/13_drivers.sql to explain the model inputs.</div>;
  }
  const top = Math.max(...here.map((d) => d.share));
  const total = here.reduce((t, d) => t + d.share, 0);
  return (
    <ul className="flex flex-col gap-2">
      {here.map((d) => (
        <li key={d.feature} className="flex items-center gap-3" title={d.detail}>
          <div className="w-[44%] min-w-0 truncate text-[12.5px] font-semibold leading-tight">{d.label}</div>
          <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary/75 transition-[width] duration-500" style={{ width: `${(d.share / top) * 100}%` }} />
          </div>
          <span className="w-9 shrink-0 text-right font-mono text-[11.5px] tnum text-muted-foreground">{Math.round((d.share / total) * 100)}%</span>
        </li>
      ))}
    </ul>
  );
}
