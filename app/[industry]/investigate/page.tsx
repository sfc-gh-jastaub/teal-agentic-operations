'use client';

import { CountUp } from '@/components/count-up';
import { CohortWaterfall, ModelInputsPanel } from '@/components/cohort-flow';
import { DecisionRail, manualRail } from '@/components/decision-rail';
import { PageError, PageLoading } from '@/components/page-state';
import { CohortPanel, LeverCards, ScenarioChain } from '@/components/scenario';
import { BannerBadge, PageBanner } from '@/components/shell/banner';
import { ModelChip, SectionHeading } from '@/components/ui-bits';
import { leverValues, parseSegments, scenarioOf, summarize } from '@/lib/compute';
import { postJson, useBundle } from '@/lib/hooks';
import { count, money } from '@/lib/money';
import type { IndustryId, Run, Segment } from '@/lib/types';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';

export default function InvestigatePage() {
  const { industry } = useParams<{ industry: IndustryId }>();
  const { data: bundle, error, refetch } = useBundle(industry);
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const qc = useQueryClient();
  const values = bundle ? leverValues(bundle.levers, scenarioOf(bundle, 'investigate').scenarioId) : [];
  const lever = values.includes(Number(search.get('lever'))) ? Number(search.get('lever')) : values[0];
  const segments = parseSegments(search.get('seg'));
  const segKey = segments.join(',');

  // Once the selection settles, prepare page 2 in the background: the manager's run (cohort and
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
  const summary = summarize(bundle.levers, scenario.scenarioId, lever, segments);
  const qs = (l: number, s: Segment[]) => `lever=${l}&seg=${s.join(',')}`;
  const set = (l: number, s: Segment[]) => router.replace(`${pathname}?${qs(l, s)}`, { scroll: false });
  const toggle = (seg: Segment) => {
    const next = segments.includes(seg) ? segments.filter((s) => s !== seg) : [...segments, seg];
    if (next.length) set(lever, next);
  };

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

      <section className="card-surface p-5 animate-rise" style={{ animationDelay: '80ms' }}>
        <SectionHeading step="1 · Scenario" title="What is happening, and what it costs if we do nothing" className="mb-3" />
        <ScenarioChain scenario={scenario} levers={bundle.levers} lever={lever} />
      </section>

      {/* 2×2: Plan | the waterfall it drives; Cohort | the model inputs behind it. Each row reads left to right. */}
      <div className="grid grid-cols-12 items-stretch gap-5">
        <section className="card-surface col-span-5 p-5 animate-rise" style={{ animationDelay: '160ms' }}>
          <SectionHeading step="2 · Plan" title={scenario.leverQuestion} sub={scenario.leverHelp} className="mb-3" />
          <LeverCards scenario={scenario} levers={bundle.levers} lever={lever} onPick={(v) => set(v, segments)} rows />
        </section>

        <section className="card-surface col-span-7 p-5 animate-rise" style={{ animationDelay: '200ms' }}>
          <SectionHeading
            step="2 + 3 · How the model builds the cohort"
            title="From the whole book to the campaign cohort"
            sub="Change the haze duration or tick a risk band, and the cohort follows."
            className="mb-3"
            right={<ModelChip name={bundle.model?.modelName} version={bundle.model?.modelVersion} auc={bundle.model?.holdoutAuc} />}
          />
          <CohortWaterfall
            industry={industry}
            scenario={scenario}
            levers={bundle.levers}
            lever={lever}
            segments={segments}
            model={bundle.model}
          />
        </section>

        <section className="card-surface col-span-5 p-5 animate-rise" style={{ animationDelay: '240ms' }}>
          <SectionHeading step="3 · Cohort" title={scenario.cohortTitle} sub="Risk bands on the model score. Tick a segment to widen it." className="mb-3" />
          <CohortPanel
            scenario={scenario}
            levers={bundle.levers}
            lever={lever}
            segments={segments}
            onToggle={toggle}
            stacked
          />
        </section>

        <section className="card-surface col-span-7 flex flex-col p-5 animate-rise" style={{ animationDelay: '280ms' }}>
          <SectionHeading
            step="Inside the model"
            title="What the model looks at"
            sub={`How much each of their own inputs moves the score at ${bundle.levers.find((l) => l.scenarioId === scenario.scenarioId && l.leverValue === lever)?.leverLabel ?? lever}, from the model's own Shapley explanations.`}
            className="mb-3"
          />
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
          <div className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Selected cohort</div>
          <div className="font-display text-[22px] font-semibold leading-tight tnum">
            {count(summary.units)} <span className="text-[15px] font-normal text-muted-foreground">{scenario.unitNoun}</span>
          </div>
        </div>
        <div className="h-10 w-px bg-border" />
        <div className="min-w-0">
          <div className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{scenario.costLabel}</div>
          <div className="font-display text-[22px] font-bold leading-tight tnum text-critical">
            <CountUp value={summary.before} format={money} />
            <span className="ml-2 text-[13px] font-normal text-muted-foreground">{count(summary.eventsBefore)} {scenario.eventNoun}</span>
          </div>
        </div>
        <ArrowRight className="h-5 w-5 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <div className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">After the campaign (est.)</div>
          <div className="font-display text-[22px] font-bold leading-tight tnum text-success">
            <CountUp value={summary.after} format={money} />
          </div>
        </div>
        <Link
          href={`/${industry}/investigate/action?${qs(lever, segments)}`}
          className="ml-auto inline-flex shrink-0 items-center gap-2 rounded-xl bg-primary px-6 py-3.5 text-[15px] font-semibold text-primary-foreground shadow-lift transition hover:brightness-110"
        >
          Create campaign for selected cohort <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
