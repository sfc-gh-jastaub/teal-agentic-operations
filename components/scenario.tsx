'use client';

/**
 * The scenario building blocks, shared by Investigate (editable) and Agent Review (read-only),
 * so the audience sees the agent ran exactly the same steps.
 */
import { AiChip, NamedIcon } from '@/components/ui-bits';
import { CountUp } from '@/components/count-up';
import { SEG_COLOR } from '@/components/haze-forecast';
import { MessageCanvas } from '@/components/email-preview';
import { type CohortSummary, leverValues, optionsAt, summarize } from '@/lib/compute';
import { postJson } from '@/lib/hooks';
import { count, money } from '@/lib/money';
import { SAMPLE } from '@/lib/sample';
import type { LeverOption, ModelCard, NbaRule, PlanLevel, Recipient, Scenario, Segment } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useMutation } from '@tanstack/react-query';
import { Activity, ArrowRight, Banknote, Check, CloudRain, RefreshCw, Sparkles, Wind } from 'lucide-react';
import { Fragment, useState } from 'react';

/* ---------- Scenario: trigger → effect → cost of doing nothing ---------- */

export function ScenarioChain({
  scenario,
  levers,
  lever,
}: {
  scenario: Scenario;
  levers: LeverOption[];
  lever: number;
}) {
  const values = leverValues(levers, scenario.scenarioId);
  const range = values.map((v) => ({ v, before: summarize(levers, scenario.scenarioId, v, ['high']).before }));
  const lo = range[0];
  const hi = range.at(-1)!;
  const cur = range.find((r) => r.v === lever) ?? lo;
  const pos = hi.before === lo.before ? 0 : (cur.before - lo.before) / (hi.before - lo.before);
  const label = options(levers, scenario, lo.v)[0]?.leverLabel;
  const labelHi = options(levers, scenario, hi.v)[0]?.leverLabel;
  const TriggerIcon = scenario.scenarioId === 'haze' ? Wind : CloudRain;

  const cards = [
    { icon: TriggerIcon, kicker: 'Trigger', text: scenario.triggerText },
    { icon: Activity, kicker: 'Effect', text: scenario.effectText },
  ];
  return (
    <div className="grid grid-cols-[1fr_auto_1fr_auto_1.25fr] items-stretch gap-2.5">
      {cards.map((c) => (
        <Fragment key={c.kicker}>
          <div className="rounded-xl border bg-card px-4 py-3.5">
            <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              <c.icon className="h-4 w-4 text-primary" /> {c.kicker}
            </div>
            <p className="mt-1.5 text-[14px] leading-relaxed">{c.text}</p>
          </div>
          <Connector />
        </Fragment>
      ))}
      <div className="rounded-xl border border-critical/25 bg-gradient-to-br from-card to-critical-soft/70 px-4 py-3.5">
        <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-critical">
          <Banknote className="h-4 w-4" /> {scenario.costLabel}
        </div>
        <p className="mt-1.5 text-[13.5px] leading-snug text-foreground/85">{scenario.impactText}</p>
        <div className="mt-2 flex items-baseline justify-between">
          <span className="font-display text-[15px] font-semibold tnum text-foreground/70">{money(lo.before)}</span>
          <span className="font-display text-[30px] font-bold leading-none tnum text-critical">
            <CountUp value={cur.before} format={money} />
          </span>
          <span className="font-display text-[15px] font-semibold tnum text-foreground/70">{money(hi.before)}</span>
        </div>
        <div className="relative mt-2 h-2 rounded-full bg-gradient-to-r from-[#fcd34d] via-[#f59e0b] to-[#c2410c]">
          <span
            className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-card bg-critical shadow-card transition-[left] duration-500"
            style={{ left: `${pos * 100}%` }}
          />
        </div>
        <div className="mt-1.5 flex justify-between text-[11.5px] text-muted-foreground">
          <span>{label}</span>
          <span>High-risk cohort</span>
          <span>{labelHi}</span>
        </div>
      </div>
    </div>
  );
}

function Connector() {
  return (
    <div className="flex items-center" aria-hidden="true">
      <span className="grid h-8 w-8 place-items-center rounded-full bg-accent text-accent-foreground">
        <ArrowRight className="h-4 w-4" />
      </span>
    </div>
  );
}

/**
 * Investigate's one-line scenario: trigger → effect → what is at stake. Before a duration is picked the cost is the
 * whole book's range across the planning cases; the chosen case's number sits in "Your call" and the footer.
 */
export function ScenarioStrip({ scenario, levers }: { scenario: Scenario; levers: LeverOption[] }) {
  const values = leverValues(levers, scenario.scenarioId);
  const book = (v: number) => {
    const o = options(levers, scenario, v);
    return { cost: o.reduce((a, x) => a + x.exposureBefore, 0), events: o.reduce((a, x) => a + x.eventsBefore, 0), label: o[0]?.leverLabel };
  };
  const lo = book(values[0]);
  const hi = book(values.at(-1)!);
  const TriggerIcon = scenario.scenarioId === 'haze' ? Wind : CloudRain;
  const item = (Icon: typeof Wind, kicker: string, body: React.ReactNode, tone?: 'critical') => (
    <div className="flex min-w-0 items-start gap-2.5">
      <span className={cn('mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg', tone ? 'bg-critical-soft text-critical' : 'bg-accent text-primary')}>
        <Icon className="h-3.5 w-3.5" />
      </span>
      <div className="min-w-0">
        <div className={cn('text-[11px] font-semibold uppercase tracking-[0.12em]', tone ? 'text-critical' : 'text-muted-foreground')}>{kicker}</div>
        <div className="text-[13px] leading-snug">{body}</div>
      </div>
    </div>
  );
  return (
    <div className="grid grid-cols-[1.1fr_auto_1fr_auto_1.1fr] items-center gap-3">
      {item(TriggerIcon, 'Trigger', scenario.triggerText)}
      <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      {item(Activity, 'Effect', scenario.effectText)}
      <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      {item(
        Banknote,
        `${scenario.costLabel}`,
        <>
          <span className="font-display text-[17px] font-bold tnum text-critical">
            {money(lo.cost)}–{money(hi.cost)}
          </span>{' '}
          <span className="text-muted-foreground">
            {scenario.valueKind === 'avoid' ? 'expected claims' : 'at stake'} · {count(lo.events)}–{count(hi.events)} {scenario.eventNoun} · {values[0]}–{values.at(-1)} days
          </span>
        </>,
        'critical',
      )}
    </div>
  );
}

function options(levers: LeverOption[], scenario: Scenario, v: number) {
  return optionsAt(levers, scenario.scenarioId, v);
}

/* ---------- Plan: one lever, each choice a card showing its result ---------- */

export function LeverCards({
  scenario,
  levers,
  lever,
  onPick,
  readOnly,
}: {
  scenario: Scenario;
  levers: LeverOption[];
  lever: number;
  onPick?: (v: number) => void;
  readOnly?: boolean;
}) {
  const values = leverValues(levers, scenario.scenarioId);
  return (
    <div className="grid grid-cols-3 gap-3">
      {values.map((v) => {
        const high = optionsAt(levers, scenario.scenarioId, v).find((o) => o.segment === 'high')!;
        const selected = v === lever;
        const Comp = readOnly ? 'div' : 'button';
        return (
          <Comp
            key={v}
            type={readOnly ? undefined : 'button'}
            onClick={readOnly ? undefined : () => onPick?.(v)}
            aria-pressed={readOnly ? undefined : selected}
            className={cn(
              'relative rounded-xl border bg-card px-4 py-3.5 text-left transition',
              !readOnly && 'hover:-translate-y-0.5 hover:shadow-lift',
              selected ? 'border-primary shadow-lift ring-2 ring-primary/25' : 'opacity-90',
              readOnly && !selected && 'opacity-60',
            )}
          >
            {selected && (
              <span className="absolute right-3.5 top-3.5 grid h-6 w-6 place-items-center rounded-full bg-primary text-primary-foreground">
                <Check className="h-3.5 w-3.5" strokeWidth={3} />
              </span>
            )}
            <div className="font-display text-[24px] font-semibold leading-none">{high.leverLabel}</div>
            <div className="mt-1 text-[11.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{high.leverNote}</div>
            <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t pt-2.5">
              <div>
                <div className="font-display text-[18px] font-semibold tnum">{count(high.units)}</div>
                <div className="text-[11.5px] leading-tight text-muted-foreground">high-risk {scenario.unitNoun}</div>
              </div>
              <div>
                <div className="font-display text-[18px] font-semibold tnum">{count(high.eventsBefore)}</div>
                <div className="text-[11.5px] leading-tight text-muted-foreground">{scenario.eventNoun}</div>
              </div>
            </div>
            <div className="mt-2.5 flex items-baseline justify-between gap-2 rounded-lg bg-critical-soft/70 px-3 py-1.5">
              <span className="text-[12px] font-medium text-critical">{scenario.valueKind === 'avoid' ? 'Do nothing' : 'Missed'}</span>
              <span className="font-display text-[19px] font-bold tnum text-critical">{money(high.exposureBefore)}</span>
            </div>
          </Comp>
        );
      })}
    </div>
  );
}

/* ---------- Cohort: who matters at this lever setting ---------- */

const SEG_STYLE: Record<Segment, { bar: string; chip: string }> = {
  high: { bar: 'bg-[#c2410c]', chip: 'border-[#c2410c]/50 bg-critical-soft text-critical' },
  medium: { bar: 'bg-[#f59e0b]', chip: 'border-[#f59e0b]/50 bg-warning-soft text-warning' },
  low: { bar: 'bg-[var(--chart-axis)]', chip: 'border-border bg-secondary text-muted-foreground' },
};

export function CohortPanel({
  scenario,
  levers,
  lever,
  segments,
  onToggle,
  readOnly,
  stacked,
  footer,
}: {
  scenario: Scenario;
  levers: LeverOption[];
  lever: number;
  segments: Segment[];
  onToggle?: (s: Segment) => void;
  readOnly?: boolean;
  /** Narrow column layout: segment rows stacked, summary below. */
  stacked?: boolean;
  footer?: React.ReactNode;
}) {
  const opts = optionsAt(levers, scenario.scenarioId, lever);
  const total = opts.reduce((a, o) => a + o.units, 0);
  const sum = summarize(levers, scenario.scenarioId, lever, segments);

  const bar = (
    <div className="flex h-9 overflow-hidden rounded-lg ring-1 ring-border">
      {opts.map((o) => {
        const on = segments.includes(o.segment);
        return (
          <div
            key={o.segment}
            className={cn('relative flex items-center justify-center transition-all duration-500', SEG_STYLE[o.segment].bar, !on && 'opacity-25')}
            style={{ width: `${Math.max(9, (o.units / total) * 100)}%` }}
            title={`${o.segmentLabel}: ${count(o.units)}`}
          >
            <span className="truncate px-1.5 text-[12px] font-semibold text-white">{count(o.units)}</span>
          </div>
        );
      })}
    </div>
  );

  if (stacked) {
    return (
      <div className="flex flex-col gap-2.5">
        {bar}
        <div className="flex flex-col gap-1.5">
          {opts.map((o) => {
            const on = segments.includes(o.segment);
            return (
              <button
                key={o.segment}
                type="button"
                disabled={readOnly}
                aria-pressed={on}
                onClick={() => onToggle?.(o.segment)}
                className={cn(
                  'flex items-center gap-3 rounded-lg border-2 px-3 py-1.5 text-left transition',
                  on ? SEG_STYLE[o.segment].chip : 'border-dashed border-border bg-card text-muted-foreground hover:bg-muted',
                )}
              >
                <span className={cn('grid h-5 w-5 shrink-0 place-items-center rounded-md border-2', on ? 'border-current bg-current' : 'border-border')}>
                  {on && <Check className="h-3 w-3 text-white" strokeWidth={3.5} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-semibold">{o.segmentLabel}</span>
                  <span className="block truncate text-[12px] opacity-90">{o.segmentRule}</span>
                </span>
                <span className="shrink-0 font-display text-[16px] font-semibold tnum text-foreground">{count(o.units)}</span>
              </button>
            );
          })}
        </div>
        {footer}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-12 gap-5">
      <div className="col-span-7">
        {bar}
        <div className="mt-3 grid grid-cols-3 gap-3">
          {opts.map((o) => {
            const on = segments.includes(o.segment);
            const Comp = readOnly ? 'div' : 'button';
            return (
              <Comp
                key={o.segment}
                type={readOnly ? undefined : 'button'}
                aria-pressed={readOnly ? undefined : on}
                onClick={readOnly ? undefined : () => onToggle?.(o.segment)}
                className={cn(
                  'rounded-xl border-2 p-3 text-left transition',
                  on ? SEG_STYLE[o.segment].chip : 'border-dashed border-border bg-card text-muted-foreground',
                  !readOnly && 'hover:shadow-card',
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[13.5px] font-semibold">{o.segmentLabel}</span>
                  {on && <Check className="h-4 w-4" strokeWidth={3} />}
                </div>
                <div className="mt-0.5 text-[12px] leading-snug opacity-90">{o.segmentRule}</div>
                <div className="mt-1.5 font-display text-[17px] font-semibold tnum text-foreground">
                  {count(o.units)} <span className="text-[12px] font-normal text-muted-foreground">{scenario.unitNoun}</span>
                </div>
              </Comp>
            );
          })}
        </div>
      </div>
      <div className="col-span-5 grid grid-cols-2 gap-3">
        <Stat label="Selected cohort" value={count(sum.units)} sub={scenario.unitNoun} />
        <Stat label={`Expected ${scenario.eventNoun}`} value={count(sum.eventsBefore)} sub="if we do nothing" />
        <Stat label={scenario.costLabel} value={money(sum.before)} tone="critical" sub="for this cohort" />
        <Stat label="After the campaign (est.)" value={money(sum.after)} tone="good" sub={`${money(sum.valueAvoided)} ${scenario.valueKind === 'avoid' ? 'avoided' : 'captured'}`} />
      </div>
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'critical' | 'good' }) {
  return (
    <div className="rounded-xl border bg-card px-3.5 py-3">
      <div className="truncate text-[12px] font-medium text-muted-foreground">{label}</div>
      <div className={cn('mt-1 font-display text-[24px] font-semibold leading-none tnum', tone === 'critical' && 'text-critical', tone === 'good' && 'text-success')}>
        {value}
      </div>
      {sub && <div className="mt-1 text-[12px] text-muted-foreground">{sub}</div>}
    </div>
  );
}

/* ---------- Cohort on page 2: switch each risk band on and see if its actions pay back ---------- */

export function CohortPayback({
  scenario,
  levers,
  lever,
  segments,
  onToggle,
  labels,
}: {
  scenario: Scenario;
  levers: LeverOption[];
  lever: number;
  segments: Segment[];
  onToggle: (s: Segment) => void;
  /** Business wording for the cost row and the events row, e.g. "Cost of the packages", "Kept out of hospital". */
  labels?: { cost: string; events: string };
}) {
  const opts = optionsAt(levers, scenario.scenarioId, lever);
  const costLabel = labels?.cost ?? 'Cost of the actions';
  const eventsLabel = labels?.events ?? scenario.impactEventsLabel;
  return (
    <div className="grid grid-cols-3 gap-3">
      {opts.map((o) => {
        const on = segments.includes(o.segment);
        const value = o.exposureBefore - o.exposureAfter;
        const net = value - o.campaignCost;
        const idle = o.campaignCost === 0;
        const pays = !idle && net >= 0;
        return (
          <button
            key={o.segment}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(o.segment)}
            className={cn(
              'flex flex-col rounded-xl border-2 p-3.5 text-left transition hover:shadow-card',
              on ? 'border-primary bg-accent/40' : 'border-dashed border-border bg-card',
            )}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-[14.5px] font-semibold">
                <span className={cn('h-2.5 w-2.5 rounded-sm', SEG_STYLE[o.segment].bar)} />
                {o.segmentLabel}
              </span>
              <span className={cn('relative h-5 w-9 shrink-0 rounded-full transition', on ? 'bg-primary' : 'bg-muted')} aria-hidden="true">
                <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-[left]', on ? 'left-[18px]' : 'left-0.5')} />
              </span>
            </span>
            <span className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-muted-foreground">{o.segmentRule}</span>
            <span className="mt-2.5 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-[12.5px]">
              <span className="text-muted-foreground">{scenario.unitNoun[0].toUpperCase() + scenario.unitNoun.slice(1)}</span>
              <span className="text-right font-semibold tnum">{count(o.units)}</span>
              <span className="text-muted-foreground">Expected {scenario.eventNoun}</span>
              <span className="text-right font-semibold tnum">{count(o.eventsBefore)}</span>
              <span className="text-muted-foreground">{costLabel}</span>
              <span className="text-right font-semibold tnum text-critical">{money(o.campaignCost)}</span>
              <span className="text-muted-foreground">{scenario.impactValueLabel}</span>
              <span className="text-right font-semibold tnum text-success">{money(value)}</span>
              <span className="text-muted-foreground">{eventsLabel}</span>
              <span className="text-right font-semibold tnum">{count(o.eventsBefore - o.eventsAfter)}</span>
            </span>
            <span className="mt-2.5 flex items-baseline justify-between gap-2 border-t pt-2 text-[13px] font-semibold">
              <span className={idle ? 'text-muted-foreground' : pays ? 'text-success' : 'text-critical'}>
                {idle ? 'No actions needed' : pays ? `Pays back ${(value / o.campaignCost).toFixed(1)}×` : "Doesn't pay back"}
              </span>
              {!idle && (
                <span className={cn('font-display text-[15px] tnum', pays ? 'text-success' : 'text-critical')}>
                  {net >= 0 ? '+' : '−'}
                  {money(Math.abs(net))}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Actions: the next-best-action ladder ---------- */

const LEVEL_STYLE: Record<string, string> = {
  L1: 'bg-accent text-accent-foreground',
  L2: 'bg-[#0fa39a] text-white',
  L3: 'bg-ink text-white dark:bg-[#2dd4bf] dark:text-ink',
};

export function NbaLadder({ rules, note }: { rules: NbaRule[]; note?: string }) {
  const actions = rules.filter((r) => r.level !== 'X');
  const suppress = rules.find((r) => r.level === 'X');
  const max = Math.max(1, ...actions.map((r) => r.units));
  return (
    <div>
      <div className="overflow-hidden rounded-xl border">
        <div className="grid grid-cols-[64px_1.6fr_1.3fr_150px] gap-4 bg-muted px-4 py-2 text-[11.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
          <span>Level</span>
          <span>Action</span>
          <span>Rule</span>
          <span className="text-right">Assigned</span>
        </div>
        {actions.map((r, i) => (
          <div key={r.level} className="grid grid-cols-[64px_1.6fr_1.3fr_150px] items-center gap-4 border-t px-4 py-3.5 animate-rise" style={{ animationDelay: `${i * 90}ms` }}>
            <span className={cn('w-fit rounded-md px-2 py-1 font-display text-[13px] font-bold', LEVEL_STYLE[r.level])}>{r.level}</span>
            <span className="flex items-center gap-2.5 text-[14.5px] font-semibold">
              <NamedIcon name={r.icon} className="h-4 w-4 shrink-0 text-primary" />
              {r.action}
            </span>
            <span className="text-[13px] text-muted-foreground">{r.ruleText}</span>
            <span className="flex flex-col items-end gap-1">
              <span className="font-display text-[17px] font-semibold tnum">
                {count(r.units)} <span className="text-[12px] font-normal text-muted-foreground">{r.unitText}</span>
              </span>
              <span className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                <span className="block h-full rounded-full bg-primary animate-grow-x" style={{ width: `${(r.units / max) * 100}%` }} />
              </span>
            </span>
          </div>
        ))}
        {suppress && (
          <div className="grid grid-cols-[64px_1.6fr_1.3fr_150px] items-center gap-4 border-t bg-muted/60 px-4 py-3 text-muted-foreground">
            <span className="w-fit rounded-md border border-dashed px-2 py-1 text-[12px] font-bold">Rule</span>
            <span className="flex items-center gap-2.5 text-[14px] font-semibold">
              <NamedIcon name={suppress.icon} className="h-4 w-4 shrink-0" />
              {suppress.action}
            </span>
            <span className="text-[13px]">{suppress.ruleText}</span>
            <span className="text-right font-display text-[16px] font-semibold tnum">
              {count(suppress.units)} <span className="text-[12px] font-normal">{suppress.unitText}</span>
            </span>
          </div>
        )}
      </div>
      <p className="mt-2 text-[12.5px] text-muted-foreground">
        {note ?? 'Levels are cumulative: each includes the actions below it. Suppression rule applied.'}
      </p>
    </div>
  );
}

/** A per-unit price in full: S$3.20, S$36, S$1,600. */
function unitPrice(n: number): string {
  const cents = n < 10 && !Number.isInteger(n) ? 2 : 0;
  return `S$${n.toLocaleString('en-SG', { minimumFractionDigits: cents, maximumFractionDigits: cents })}`;
}

/**
 * The next best action for the whole book: what each package costs, what it is assumed to do, who
 * gets it, and how many in each segment. Segments switched on in the cohort step are highlighted.
 */
export function NbaTable({
  nba,
  planLevels,
  levers,
  scenario,
  lever,
  segments,
  explain,
  effectText,
  note,
}: {
  nba: NbaRule[];
  planLevels: PlanLevel[];
  levers: LeverOption[];
  scenario: Scenario;
  lever: number;
  segments: Segment[];
  explain: string;
  /** Chip text for a level's assumed effect, given it as a whole percent. */
  effectText: (pct: number) => string;
  note?: string;
}) {
  const options = optionsAt(levers, scenario.scenarioId, lever);
  const rows = planLevels.filter((p) => p.scenarioId === scenario.scenarioId && p.leverValue === lever);
  const unitsAt = (level: string | null, seg: Segment) =>
    rows.filter((p) => (level === null || p.level === level) && p.segment === seg).reduce((a, p) => a + p.units, 0);
  const rules = nba.filter((r) => r.scenarioId === scenario.scenarioId).sort((a, b) => a.level.localeCompare(b.level));
  const actions = rules.filter((r) => r.level !== 'X');
  const suppress = rules.find((r) => r.level === 'X');
  const grid = 'grid grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)_repeat(3,96px)] gap-x-3 px-4';
  const segCells = (level: string | null, strong = false) =>
    options.map((o) => {
      const n = unitsAt(level, o.segment);
      const on = segments.includes(o.segment);
      return (
        <span
          key={o.segment}
          className={cn(
            '-mx-1.5 flex items-center justify-end px-1.5 py-3 font-display tnum',
            on ? 'bg-primary/[0.07]' : 'text-muted-foreground/70',
            strong ? 'text-[15px] font-bold' : 'text-[15px] font-semibold',
            !n && 'font-normal text-muted-foreground/50',
          )}
        >
          {n ? count(n) : '–'}
        </span>
      );
    });

  return (
    <div>
      <p className="mb-3 max-w-[72ch] text-[14px] leading-relaxed text-foreground/85">{explain}</p>
      <div className="overflow-hidden rounded-xl border">
        <div className={cn(grid, 'bg-muted text-[11.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground')}>
          <span className="py-2">Package</span>
          <span className="py-2">Given when</span>
          {options.map((o) => (
            <span
              key={o.segment}
              className={cn(
                '-mx-1.5 flex items-center justify-end gap-1.5 whitespace-nowrap px-1.5 py-2 normal-case tracking-normal text-[12px]',
                segments.includes(o.segment) ? 'bg-primary/[0.1] text-foreground' : '',
              )}
            >
              <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: SEG_COLOR[o.segment] }} />
              {o.segmentLabel}
            </span>
          ))}
        </div>
        {actions.map((r, i) => (
          <div key={r.level} className={cn(grid, 'border-t animate-rise')} style={{ animationDelay: `${i * 90}ms` }}>
            <span className="flex min-w-0 items-center py-3">
              <span className="min-w-0">
                <span className="block text-[14px] font-semibold leading-snug">{r.action}</span>
                <span className="mt-1.5 flex flex-wrap gap-1.5 whitespace-nowrap text-[11.5px] tnum">
                  <span className="rounded bg-secondary px-1.5 py-0.5 font-semibold">{unitPrice(r.unitCost ?? 0)} each</span>
                  {Boolean(r.effect) && (
                    <span className="rounded bg-accent px-1.5 py-0.5 font-semibold text-accent-foreground">
                      {effectText(Math.round((r.effect ?? 0) * 100))}
                    </span>
                  )}
                </span>
              </span>
            </span>
            <span className="flex items-center py-3 text-[13px] leading-snug text-muted-foreground">{r.ruleText}</span>
            {segCells(r.level)}
          </div>
        ))}
        {suppress && (
          <div className={cn(grid, 'border-t bg-muted/50 text-muted-foreground')}>
            <span className="flex items-center py-3 text-[14px] font-semibold">{suppress.action}</span>
            <span className="flex items-center py-3 text-[13px]">{suppress.ruleText}</span>
            {segCells(suppress.level)}
          </div>
        )}
        <div className={cn(grid, 'border-t-2 bg-card')}>
          <span className="flex items-center py-3 text-[12px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            Total {scenario.unitNoun}
          </span>
          <span />
          {segCells(null, true)}
        </div>
      </div>
      {note && <p className="mt-2 text-[12.5px] text-muted-foreground">{note}</p>}
    </div>
  );
}

/* ---------- Message: one real cohort member per level, drafted by Cortex ---------- */

type LiveDraft = { subject: string; body: string; model: string; latencyMs: number };

export function MessagePreview({
  scenario,
  messages,
  runId,
  loading,
}: {
  scenario: Scenario;
  messages: Recipient[];
  runId?: string;
  /** Cortex is still drafting this run's examples. */
  loading?: boolean;
}) {
  const list = [...messages].sort((a, b) => a.sort - b.sort);
  const [level, setLevel] = useState<string | undefined>(undefined);
  const [live, setLive] = useState<Record<string, LiveDraft>>({});
  const r = list.find((x) => x.level === level) ?? list[0];
  const redraft = useMutation({
    mutationFn: (lv: string) => postJson<LiveDraft>(`/api/runs/${runId}/redraft`, { level: lv }),
    onSuccess: (d, lv) => setLive((m) => ({ ...m, [lv]: d })),
  });

  if (!r) {
    return (
      <div className="grid grid-cols-[220px_1fr] gap-4" aria-busy="true">
        <div className="flex flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[62px] rounded-xl border bg-muted/60 animate-shimmer" />
          ))}
        </div>
        <div className="flex min-h-[260px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-ai/30 bg-ai-soft/20 text-center animate-shimmer">
          <Sparkles className="h-5 w-5 text-ai" />
          <div className="text-[14px] font-semibold text-ai">{loading ? 'Cortex is drafting for real cohort members…' : 'No messages drafted yet'}</div>
          <div className="text-[12.5px] text-muted-foreground">One example per action level, written from each person&apos;s record</div>
        </div>
      </div>
    );
  }

  const d = live[r.level];
  const subject = d?.subject ?? r.subject ?? '';
  const body = d?.body ?? r.body ?? '';
  const pending = redraft.isPending && redraft.variables === r.level;

  return (
    <div className="grid grid-cols-[220px_1fr] gap-4">
      <div className="flex flex-col gap-2">
        {list.map((x) => (
          <button
            key={x.level}
            type="button"
            onClick={() => setLevel(x.level)}
            aria-pressed={x.level === r.level}
            className={cn(
              'rounded-xl border p-3 text-left transition',
              x.level === r.level ? 'border-primary bg-accent/60 ring-1 ring-primary/30' : 'bg-card hover:bg-muted',
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[14px] font-semibold">{x.displayName}</span>
              <span className={cn('rounded px-1.5 py-0.5 font-display text-[11px] font-bold', LEVEL_STYLE[x.level])}>{x.level}</span>
            </div>
            <div className="mt-0.5 truncate text-[12px] text-muted-foreground">{x.roleLabel}</div>
            {x.note && <div className="mt-0.5 truncate text-[11.5px] font-semibold text-warning">{x.note}</div>}
          </button>
        ))}
        <p className="mt-1 text-[11.5px] leading-snug text-muted-foreground">
          {list.some((x) => x.note)
            ? 'Real members, names masked. One example per level; a level this cohort does not need is shown from outside it.'
            : 'Real cohort members, names masked. One example per level.'}
        </p>
      </div>

      <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card shadow-card">
        <div className="border-b bg-muted/30 px-5 py-2 text-[12px] leading-snug text-muted-foreground">
          {r.note && <span className="font-semibold text-warning">{r.note}. </span>}
          <span className="font-semibold text-foreground/70">From their record:</span> {r.facts}
        </div>
        <div className={cn('relative', pending && 'animate-shimmer')}>
          <div className={cn('transition-opacity', pending && 'opacity-40')}>
            <MessageCanvas scenario={scenario} recipient={r} subject={subject} body={body} />
          </div>
        </div>
        <div className="mt-auto flex items-center gap-3 border-t px-4 py-2.5">
          <AiChip
            className="min-w-0 truncate"
            model={`${(d ?? r).model ?? 'Cortex'} · ${(((d ?? r).latencyMs ?? 0) / 1000).toFixed(1)}s`}
            label={d ? (SAMPLE ? 'Sample AI response · recorded redraft' : 'Redrafted live · Cortex AI_COMPLETE') : 'Cortex AI_COMPLETE'}
          />
          {runId && (
            <button
              type="button"
              onClick={() => redraft.mutate(r.level)}
              disabled={redraft.isPending}
              className="ml-auto flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12.5px] font-semibold text-ai transition hover:border-ai/50 hover:bg-ai-soft disabled:opacity-60"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', pending && 'animate-spin')} />
              {pending ? 'Drafting…' : SAMPLE ? 'Redraft' : 'Redraft live'}
            </button>
          )}
        </div>
        {redraft.error && <div className="border-t px-4 py-2 text-[12.5px] text-critical">{redraft.error.message}</div>}
      </div>
    </div>
  );
}

/* ---------- Impact: what the campaign prevents or captures, and the net value ---------- */

export function ImpactPanel({ scenario, summary, compact }: { scenario: Scenario; summary: CohortSummary; compact?: boolean }) {
  const afterPct = summary.before ? (summary.after / summary.before) * 100 : 0;
  return (
    <div>
      <div className="text-[12.5px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Net value</div>
      <div className={cn('font-display font-bold leading-none tnum text-success', compact ? 'mt-1 text-[40px]' : 'mt-1.5 text-[54px]')}>
        <CountUp value={summary.net} format={money} />
      </div>
      <div className="mt-1 text-[13px] text-muted-foreground">after campaign cost</div>

      <div className="mt-5 space-y-2.5">
        <div>
          <div className="flex justify-between text-[12.5px]">
            <span className="text-muted-foreground">{scenario.costLabel} · this cohort</span>
            <span className="font-semibold tnum">{money(summary.before)}</span>
          </div>
          <div className="mt-1 h-2.5 rounded-full bg-critical/80" />
        </div>
        <div>
          <div className="flex justify-between text-[12.5px]">
            <span className="text-muted-foreground">After the campaign</span>
            <span className="font-semibold tnum">{money(summary.after)}</span>
          </div>
          <div className="mt-1 h-2.5 rounded-full bg-secondary">
            <div className="h-full rounded-full bg-[#f59e0b] animate-grow-x" style={{ width: `${afterPct}%` }} />
          </div>
        </div>
      </div>

      <dl className="mt-5 divide-y rounded-xl border">
        <Row label={scenario.impactEventsLabel} value={count(summary.eventsAvoided)} />
        <Row label={scenario.impactValueLabel} value={money(summary.valueAvoided)} tone="good" />
        <Row label={scenario.costItemLabel} value={`−${money(summary.cost)}`} />
        <Row label="Net value" value={money(summary.net)} strong />
      </dl>
    </div>
  );
}

function Row({ label, value, tone, strong }: { label: string; value: string; tone?: 'good'; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between px-4 py-2.5">
      <dt className={cn('text-[13.5px]', strong ? 'font-semibold' : 'text-muted-foreground')}>{label}</dt>
      <dd className={cn('font-display text-[16px] font-semibold tnum', tone === 'good' && 'text-success', strong && 'text-[18px]')}>{value}</dd>
    </div>
  );
}

