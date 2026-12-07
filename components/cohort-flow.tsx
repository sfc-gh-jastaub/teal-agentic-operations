'use client';

/**
 * How the risk model turns the whole book into the campaign cohort, for the Investigate page's
 * right-hand column: a waterfall (everyone scored → high / medium / low bands → the bands ticked in
 * Cohort) beside Plan, and, beside Cohort, the inputs that move the score, ranked, from the model's
 * Shapley explanations (TEAL_OPS.ML.RISK_DRIVERS).
 * Every number is from the bundle: PLAN_OPTIONS (model scores × fixed segment cut-offs) and DRIVERS.
 */
import { CountUp } from '@/components/count-up';
import { leverValues, optionsAt, pct, summarize } from '@/lib/compute';
import { count, money } from '@/lib/money';
import type { IndustryId, LeverOption, ModelCard, RiskDriver, Scenario, Segment } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Cpu } from 'lucide-react';

/** What the haze model's score means, in the business's words. */
const MEANING: Record<IndustryId, { population: string; chance: string; short: string }> = {
  insurance: { population: 'health policyholders', chance: 'chance of a haze-related hospital admission', short: 'chance of admission' },
  automotive: { population: 'service customers', chance: 'chance of booking a cabin-filter or air-con job', short: 'chance of a booking' },
  energy: { population: 'stations', chance: 'chance of running out of masks', short: 'chance of a stock-out' },
};

const COLOR: Record<Segment, string> = {
  high: 'bg-[#c2410c]',
  medium: 'bg-[#f59e0b]',
  low: 'bg-[var(--chart-axis)]',
};

function band(o: LeverOption, opts: LeverOption[]): string {
  const high = opts.find((x) => x.segment === 'high')?.scoreMin ?? 0;
  const medium = opts.find((x) => x.segment === 'medium')?.scoreMin ?? 0;
  if (o.segment === 'high') return `≥ ${pct(high)}`;
  if (o.segment === 'medium') return `${pct(medium)}–${pct(high)}`;
  return `< ${pct(medium)}`;
}

function useFlowData(industry: IndustryId, scenario: Scenario, levers: LeverOption[], lever: number, model?: ModelCard | null) {
  const meaning = MEANING[industry];
  const opts = optionsAt(levers, scenario.scenarioId, lever);
  const total = opts.reduce((a, o) => a + o.units, 0);
  const modelName = model?.modelName?.split('.').at(-1) ?? opts[0]?.modelName?.split('.').at(-1);
  return { meaning, opts, total, modelName };
}

/** Top right: everyone the model scored → risk bands → the bands ticked in the Cohort card. */
export function CohortWaterfall({
  industry,
  scenario,
  levers,
  lever,
  segments,
  model,
}: {
  industry: IndustryId;
  scenario: Scenario;
  levers: LeverOption[];
  lever: number;
  segments: Segment[];
  model?: ModelCard | null;
}) {
  const { meaning, opts, total, modelName } = useFlowData(industry, scenario, levers, lever, model);
  const totalEvents = opts.reduce((a, o) => a + o.eventsBefore, 0);
  const sel = summarize(levers, scenario.scenarioId, lever, segments);
  return (
    <Waterfall
      opts={opts}
      total={total}
      totalEvents={totalEvents}
      segments={segments}
      sel={sel}
      scenario={scenario}
      meaning={meaning}
      modelName={modelName}
    />
  );
}

/** Bottom right: the inputs that move the score, and the model behind it. */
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
  const { meaning, opts, total, modelName } = useFlowData(industry, scenario, levers, lever, model);
  const scoredAt = opts[0]?.scoredAt
    ? new Date(opts[0].scoredAt).toLocaleString('en-SG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Singapore' })
    : undefined;
  return (
    <div className="flex h-full flex-col gap-4">
      <ModelInputs scenario={scenario} lever={lever} drivers={drivers} />
      <p className="mt-auto flex items-start gap-2 rounded-lg bg-muted/60 px-3.5 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
        <Cpu className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
        <span>
          <span className="font-semibold text-foreground">{modelName}</span>
          {model?.modelVersion ? ` ${model.modelVersion}` : ''} · XGBoost in the Snowflake Model Registry
          {model?.aucHaze ? ` · AUC ${model.aucHaze.toFixed(2)} on held-out haze episodes` : ''}. Scores each of the {count(total)} {meaning.population}{' '}
          for their {meaning.chance} at {leverValues(levers, scenario.scenarioId).join(', ')} days{scoredAt ? ` (${scoredAt} SGT)` : ''}; input effects come from its
          EXPLAIN function on {count((drivers ?? [])[0]?.sampleN ?? 0)} of them.
        </span>
      </p>
    </div>
  );
}

/* ---------- Everyone → bands → selected, at true scale ---------- */

function Waterfall({
  opts,
  total,
  totalEvents,
  segments,
  sel,
  scenario,
  meaning,
  modelName,
}: {
  opts: LeverOption[];
  total: number;
  totalEvents: number;
  segments: Segment[];
  sel: ReturnType<typeof summarize>;
  scenario: Scenario;
  meaning: (typeof MEANING)[IndustryId];
  modelName?: string;
}) {
  const byseg = Object.fromEntries(opts.map((o) => [o.segment, o])) as Partial<Record<Segment, LeverOption>>;
  const h = byseg.high?.units ?? 0;
  const m = byseg.medium?.units ?? 0;
  const share = (n: number) => (total ? (n / total) * 100 : 0);
  // Descending waterfall: high is the top slice of the total, then medium, then low from the floor.
  const floating: { o: LeverOption; bottom: number }[] = [
    byseg.high && { o: byseg.high, bottom: share(total - h) },
    byseg.medium && { o: byseg.medium, bottom: share(total - h - m) },
    byseg.low && { o: byseg.low, bottom: 0 },
  ].filter((x): x is { o: LeverOption; bottom: number } => Boolean(x));
  const picked = opts.filter((o) => segments.includes(o.segment));

  return (
    <div>
      <div className="relative grid h-[230px] grid-cols-5 pt-8">
        <Column level={100}>
          <Bar bottom={0} height={100} className="bg-primary/80" />
          <Label at={100} value={total} />
        </Column>
        {floating.map(({ o, bottom }) => {
          const on = segments.includes(o.segment);
          return (
            <Column key={o.segment} level={bottom + share(o.units)} connect>
              <Bar bottom={bottom} height={share(o.units)} className={cn(COLOR[o.segment], !on && 'opacity-25')} dashed={!on} />
              <Label at={bottom + share(o.units)} value={o.units} muted={!on} />
            </Column>
          );
        })}
        <Column level={share(sel.units)}>
          <div
            className="absolute bottom-0 left-[28%] flex w-[44%] flex-col-reverse overflow-hidden rounded-t-md ring-2 ring-foreground/70 transition-[height] duration-500"
            style={{ height: `max(3px, ${share(sel.units)}%)` }}
          >
            {[...picked].reverse().map((o) => (
              <div key={o.segment} className={cn('w-full transition-[height] duration-500', COLOR[o.segment])} style={{ height: `${sel.units ? (o.units / sel.units) * 100 : 0}%` }} />
            ))}
          </div>
          <Label at={share(sel.units)} value={sel.units} strong />
        </Column>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 border-t border-border" />
      </div>

      <div className="mt-2 grid grid-cols-5 gap-1 text-center">
        <Caption title={`All ${meaning.population}`} lines={[`scored by ${modelName ?? 'the model'}`, `${count(totalEvents)} expected ${scenario.eventNoun}`]} />
        {floating.map(({ o }) => (
          <Caption
            key={o.segment}
            title={o.segmentLabel}
            tone={o.segment}
            muted={!segments.includes(o.segment)}
            lines={[`${band(o, opts)} ${meaning.short}`, `${count(o.eventsBefore)} expected ${scenario.eventNoun}`]}
          />
        ))}
        <Caption
          title="Selected cohort"
          strong
          lines={[`${count(sel.eventsBefore)} expected ${scenario.eventNoun}`, `${money(sel.before)} ${scenario.valueKind === 'avoid' ? 'at stake' : 'to win'}`]}
        />
      </div>
    </div>
  );
}

function Column({ children, level, connect }: { children: React.ReactNode; level: number; connect?: boolean }) {
  return (
    <div className="relative">
      {/* Dashed step from the previous bar's edge into this one, at this bar's top. */}
      {connect && (
        <span
          aria-hidden="true"
          className="absolute left-[-28%] w-[56%] border-t border-dashed border-muted-foreground/45 transition-[bottom] duration-500"
          style={{ bottom: `${level}%` }}
        />
      )}
      {children}
    </div>
  );
}

function Bar({ bottom, height, className, dashed }: { bottom: number; height: number; className: string; dashed?: boolean }) {
  return (
    <div
      className={cn(
        'absolute left-[28%] w-[44%] rounded-[3px] transition-[bottom,height,opacity] duration-500',
        dashed && 'outline outline-1 outline-dashed outline-muted-foreground/50',
        className,
      )}
      style={{ bottom: `${bottom}%`, height: `max(3px, ${height}%)` }}
    />
  );
}

function Label({ at, value, muted, strong }: { at: number; value: number; muted?: boolean; strong?: boolean }) {
  return (
    <span
      className={cn(
        'absolute inset-x-0 text-center font-display font-semibold tnum transition-[bottom] duration-500',
        strong ? 'text-[17px] text-foreground' : 'text-[14px]',
        muted ? 'text-muted-foreground' : 'text-foreground',
      )}
      style={{ bottom: `calc(${at}% + 5px)` }}
    >
      <CountUp value={value} format={count} duration={500} />
    </span>
  );
}

function Caption({ title, lines, tone, muted, strong }: { title: string; lines: string[]; tone?: Segment; muted?: boolean; strong?: boolean }) {
  return (
    <div className={cn('min-w-0 px-0.5', muted && 'opacity-55')}>
      <div className={cn('flex items-center justify-center gap-1.5 text-[12.5px] font-semibold leading-tight', strong && 'text-foreground')}>
        {tone && <span className={cn('h-2 w-2 shrink-0 rounded-sm', COLOR[tone])} />}
        {title}
      </div>
      {lines.map((l) => (
        <div key={l} className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">
          {l}
        </div>
      ))}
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
    <ul className="flex flex-col gap-1.5">
      {here.map((d) => (
        <li key={d.feature} className="flex items-center gap-3">
          <div className="w-[48%] min-w-0">
            <div className="text-[12.5px] font-semibold leading-tight">{d.label}</div>
            <div className="text-[11px] leading-tight text-muted-foreground">{d.detail}</div>
          </div>
          <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary/75 transition-[width] duration-500" style={{ width: `${(d.share / top) * 100}%` }} />
          </div>
          <span className="w-9 shrink-0 text-right font-mono text-[11.5px] tnum text-muted-foreground">{Math.round((d.share / total) * 100)}%</span>
        </li>
      ))}
    </ul>
  );
}
