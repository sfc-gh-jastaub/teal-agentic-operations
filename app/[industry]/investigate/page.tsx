'use client';

import { CountUp } from '@/components/count-up';
import { CostConcentration, ModelInputsPanel } from '@/components/cohort-flow';
import { DecisionRail, manualRail } from '@/components/decision-rail';
import { PageError, PageLoading } from '@/components/page-state';
import { ForecastImpact, forecastPeak, HazeCall } from '@/components/haze-forecast';
import { ScenarioStrip } from '@/components/scenario';
import { BannerBadge, PageBanner } from '@/components/shell/banner';
import { SectionHeading } from '@/components/ui-bits';
import { leverValues, optionsAt, parseSegments, scenarioOf } from '@/lib/compute';
import { postJson, useBundle } from '@/lib/hooks';
import { count, money } from '@/lib/money';
import type { IndustryId, Run, Segment } from '@/lib/types';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';

/** Forecast tile title, in each business's terms. */
const FORECAST_TITLE: Record<IndustryId, string> = {
  insurance: 'Singapore Air Quality Forecast & Expected Hospital Admissions',
  automotive: 'Singapore Air Quality Forecast & Expected Service Jobs',
  energy: 'Singapore Air Quality Forecast & Expected Stock-Out Days',
};

/** Exposure tile title, in each business's terms. */
const EXPOSURE_TITLE: Record<IndustryId, string> = {
  insurance: 'Claims Exposure by Risk Segment',
  automotive: 'Revenue at Stake by Risk Segment',
  energy: 'Sales at Stake by Risk Segment',
};


export default function InvestigatePage() {
  const { industry } = useParams<{ industry: IndustryId }>();
  const { data: bundle, error, refetch } = useBundle(industry);
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const qc = useQueryClient();
  const values = bundle ? leverValues(bundle.levers, scenarioOf(bundle, 'investigate').scenarioId) : [];
  const lever = values.includes(Number(search.get('lever'))) ? Number(search.get('lever')) : values[0];
  // The cohort is chosen on page 2; page 1 only carries it through (high risk unless changed there).
  const segments = parseSegments(search.get('seg'));
  const segKey = segments.join(',');

  // Once the haze duration settles, prepare page 2 in the background: the manager's run (cohort and
  // actions, via the agent's own tools) and Cortex's example drafts for real cohort members.
  useEffect(() => {
    if (!bundle || lever === undefined) return;
    const t = setTimeout(async () => {
      try {
        const run = await qc.fetchQuery({
          queryKey: ['manager-run', industry, lever, segKey],
          queryFn: () => postJson<Run>('/api/runs', { industry, lever, segments: segKey.split(',') }),
          staleTime: Infinity,
          gcTime: 30 * 60_000,
        });
        await qc.prefetchQuery({
          queryKey: ['run-drafts', run.run.runId],
          queryFn: () => postJson<Run>(`/api/runs/${run.run.runId}/draft`, {}),
          staleTime: Infinity,
          gcTime: 30 * 60_000,
        });
      } catch {
        // Page 2 builds it on arrival instead.
      }
    }, 1500);
    return () => clearTimeout(t);
  }, [bundle, industry, lever, segKey, qc]);

  if (error) return <PageError message={error.message} onRetry={() => refetch()} />;
  if (!bundle) return <PageLoading />;

  const scenario = scenarioOf(bundle, 'investigate');
  const opts = optionsAt(bundle.levers, scenario.scenarioId, lever);
  const book = {
    cost: opts.reduce((a, o) => a + o.exposureBefore, 0),
    events: opts.reduce((a, o) => a + o.eventsBefore, 0),
  };
  const high = opts.find((o) => o.segment === 'high');
  const leverLabel = opts[0]?.leverLabel ?? String(lever);
  const qs = (l: number, s: Segment[]) => `lever=${l}&seg=${s.join(',')}`;
  const pick = (l: number) => router.replace(`${pathname}?${qs(l, segments)}`, { scroll: false });
  const showOutlook = scenario.scenarioId === 'haze' && Boolean(bundle.outlook?.length);
  const peak = showOutlook ? forecastPeak(scenario, bundle.levers, lever, bundle.outlook!) : undefined;

  return (
    <div className="flex flex-col gap-5">
      <PageBanner
        industry={industry}
        brand={bundle.persona.brand}
        title={scenario.navLabel}
        subtitle={<>Scenario &amp; Plan · step 1 of 2 · {scenario.title}</>}
        badge={<BannerBadge tone="risk">Investigate</BannerBadge>}
      >
        <DecisionRail steps={manualRail(1)} />
      </PageBanner>

      <section className="card-surface px-5 py-3.5 animate-rise" style={{ animationDelay: '80ms' }}>
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">1 · Scenario</div>
        <ScenarioStrip scenario={scenario} levers={bundle.levers} />
      </section>

      {/* Row 1: the haze outlook and what it does (left), the call on how long it lasts (right).
          Row 2: where the cost sits | the model inputs behind the scores. */}
      <div className="grid auto-rows-fr grid-cols-12 items-stretch gap-5">
        <section className="card-surface col-span-7 flex flex-col p-4 animate-rise" style={{ animationDelay: '160ms' }}>
          <SectionHeading
            step="2 · Plan"
            title={FORECAST_TITLE[industry]}
            className="mb-2"
            right={
              peak && (
                <span className="shrink-0 text-right text-[12px] leading-tight text-muted-foreground">
                  <span className="block font-semibold uppercase tracking-[0.1em]">Peak</span>
                  <span className="font-display text-[15px] font-semibold text-foreground tnum">{peak.date}</span> · {count(peak.events)}/day
                </span>
              )
            }
          />
          {showOutlook ? (
            <ForecastImpact scenario={scenario} levers={bundle.levers} lever={lever} outlook={bundle.outlook!} />
          ) : (
            <p className="grid flex-1 place-items-center rounded-lg bg-muted/50 p-6 text-[12.5px] text-muted-foreground">Run sql/01_tables.sql (PSI_OUTLOOK) to load the outlook.</p>
          )}
        </section>

        <section className="card-surface col-span-5 flex flex-col p-4 animate-rise" style={{ animationDelay: '200ms' }}>
          <SectionHeading step="2 · Plan" title="Haze Duration Scenario" className="mb-2.5" />
          <HazeCall scenario={scenario} levers={bundle.levers} lever={lever} onPick={pick} hazePast={bundle.hazePast} />
        </section>

        <section className="card-surface col-span-7 p-5 animate-rise" style={{ animationDelay: '240ms' }}>
          <SectionHeading step="Exposure" title={EXPOSURE_TITLE[industry]} sub={`${leverLabel} · no action`} className="mb-3" />
          <CostConcentration industry={industry} scenario={scenario} levers={bundle.levers} lever={lever} />
        </section>

        <section className="card-surface col-span-5 flex flex-col p-5 animate-rise" style={{ animationDelay: '280ms' }}>
          <SectionHeading step="Model" title="Risk Score Drivers" sub={`Share of score impact by input · ${leverLabel} · Shapley values`} className="mb-3" />
          <ModelInputsPanel
            industry={industry}
            scenario={scenario}
            levers={bundle.levers}
            lever={lever}
            model={bundle.model}
            drivers={bundle.drivers}
          />
        </section>
      </div>

      <div
        className="card-surface sticky bottom-4 z-30 flex items-center gap-6 px-6 py-3.5 animate-rise"
        style={{ animationDelay: '300ms', boxShadow: 'var(--shadow-lift)' }}
      >
        <div className="min-w-0">
          <div className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{scenario.costLabel}</div>
          <div className="font-display text-[22px] font-bold leading-tight tnum text-critical">
            <CountUp value={book.cost} format={money} />
            <span className="ml-2 text-[13px] font-normal text-muted-foreground">
              {leverLabel} · {count(book.events)} {scenario.eventNoun}, all {scenario.unitNoun}
            </span>
          </div>
        </div>
        {high && (
          <>
            <div className="h-10 w-px bg-border" />
            <div className="min-w-0">
              <div className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">High-risk segment</div>
              <div className="font-display text-[22px] font-bold leading-tight tnum">
                {money(high.exposureBefore)}
                <span className="ml-2 text-[13px] font-normal text-muted-foreground">
                  {book.cost ? Math.round((high.exposureBefore / book.cost) * 100) : 0}% of total · {count(high.units)} {scenario.unitNoun}
                </span>
              </div>
            </div>
          </>
        )}
        <Link
          href={`/${industry}/investigate/action?${qs(lever, segments)}`}
          className="ml-auto inline-flex shrink-0 items-center gap-2 rounded-xl bg-primary px-6 py-3.5 text-[15px] font-semibold text-primary-foreground shadow-lift transition hover:brightness-110"
        >
          Plan Response <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
