'use client';

import { DecisionRail, manualRail } from '@/components/decision-rail';
import { PageError, PageLoading } from '@/components/page-state';
import { CohortPayback, MessagePreview, NbaLadder } from '@/components/scenario';
import { BannerBadge, PageBanner } from '@/components/shell/banner';
import { SectionHeading } from '@/components/ui-bits';
import { leverValues, parseSegments, planNba, reachedOf, scenarioOf, summarize } from '@/lib/compute';
import { postJson, useBundle } from '@/lib/hooks';
import { count, money } from '@/lib/money';
import type { IndustryId, Run, Segment } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Loader2, Send, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

/** The Send panel's figures, in this order, in each business's words. */
const SEND_LABELS: Record<IndustryId, { total: string; target: string; expected: string; reduction: string; value: string }> = {
  insurance: {
    total: 'Policyholders Total',
    target: 'Policyholders in Target Segment',
    expected: 'Expected Number of Hospital Admissions',
    reduction: 'Expected Reduction of Hospital Admissions',
    value: 'Claim Cost Avoided',
  },
  automotive: {
    total: 'Customers Total',
    target: 'Customers in Target Segment',
    expected: 'Expected Number of Service Jobs',
    reduction: 'Extra Service Jobs Captured',
    value: 'Service Revenue Captured',
  },
  energy: {
    total: 'Stations Total',
    target: 'Stations in Target Segment',
    expected: 'Expected Stock-Out Days',
    reduction: 'Expected Reduction of Stock-Out Days',
    value: 'Sales Recovered',
  },
};

/** Row labels on the cohort cards, in each business's words. */
const COHORT_LABELS: Record<IndustryId, { cost: string; events: string }> = {
  insurance: { cost: 'Cost of the packages', events: 'Kept out of hospital' },
  automotive: { cost: 'Cost of the offers', events: 'Extra service jobs' },
  energy: { cost: 'Cost of the actions', events: 'Stock-out days avoided' },
};

/** Insurance picks each person's package by value; the other businesses still use their rule ladders. */
const LADDER_NOTE: Partial<Record<IndustryId, string>> = {
  insurance: 'Selection: highest expected net saving per policyholder (claims avoided minus package cost), from their risk score. Consent suppression applied.',
};

export default function ActionPage() {
  const { industry } = useParams<{ industry: IndustryId }>();
  const { data: bundle, error, refetch } = useBundle(industry);
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const qc = useQueryClient();

  const scenario = bundle ? scenarioOf(bundle, 'investigate') : undefined;
  const values = bundle && scenario ? leverValues(bundle.levers, scenario.scenarioId) : [];
  const lever = values.includes(Number(search.get('lever'))) ? Number(search.get('lever')) : (scenario?.demoLever ?? 7);
  const segments = parseSegments(search.get('seg'));
  const segKey = segments.join(',');

  // Switching cohorts or the haze length re-runs BUILD_COHORT and the drafts, so wait until the picks settle.
  const wantKey = `${lever}|${segKey}`;
  const [runKey, setRunKey] = useState(wantKey);
  useEffect(() => {
    const t = setTimeout(() => setRunKey(wantKey), 700);
    return () => clearTimeout(t);
  }, [wantKey]);
  const [runLever, runSegs] = [Number(runKey.split('|')[0]), runKey.split('|')[1]];

  // The manager's run: same BUILD_COHORT and ASSIGN_ACTIONS tools the agent uses, then Cortex drafts.
  const run = useQuery({
    queryKey: ['manager-run', industry, runLever, runSegs],
    queryFn: () => postJson<Run>('/api/runs', { industry, lever: runLever, segments: runSegs.split(',') }),
    enabled: Boolean(bundle),
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    retry: false,
  });
  const runId = run.data?.run.runId;
  const drafts = useQuery({
    queryKey: ['run-drafts', runId],
    queryFn: () => postJson<Run>(`/api/runs/${runId}/draft`, {}),
    enabled: Boolean(runId),
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    retry: false,
  });

  const send = useMutation({
    // The server reads lever and segments from the run; the static sample has no run table, so it uses these.
    mutationFn: () =>
      postJson<{ campaignId: string }>(`/api/runs/${runId}/send`, { approver: bundle?.persona.personaName, lever, segments }),
    onSuccess: ({ campaignId }) => {
      // Navigate first: the Hub shows this morning's numbers, then counts up as the new row lands.
      router.push(`/${industry}/hub?launched=${campaignId}`);
      void qc.invalidateQueries({ queryKey: ['personas'] });
      qc.removeQueries({ queryKey: ['manager-run', industry] });
    },
  });

  if (error) return <PageError message={error.message} onRetry={() => refetch()} />;
  if (!bundle || !scenario) return <PageLoading />;

  const summary = summarize(bundle.levers, scenario.scenarioId, lever, segments);
  const rules = planNba(bundle.nba, bundle.planLevels, scenario, lever, segments);
  const reached = reachedOf(rules);
  // The actions step shows the next best action for the whole book; the cohort step then decides who receives it.
  const allSegments: Segment[] = ['high', 'medium', 'low'];
  const book = summarize(bundle.levers, scenario.scenarioId, lever, allSegments);
  const bookRules = planNba(bundle.nba, bundle.planLevels, scenario, lever, allSegments);
  const held = bookRules.find((r) => r.level === 'X' && r.units > 0);
  const leverLabel = bundle.levers.find((l) => l.scenarioId === scenario.scenarioId && l.leverValue === lever)?.leverLabel;
  const ready = Boolean(runId) && runKey === wantKey && !run.isFetching;
  const busy = send.isPending || send.isSuccess;
  const labels = SEND_LABELS[industry];
  const figures: [string, string][] = [
    [labels.total, count(book.units)],
    [labels.target, count(summary.units)],
    [labels.expected, count(summary.eventsBefore)],
    [labels.reduction, count(summary.eventsAvoided)],
    [labels.value, money(summary.valueAvoided)],
    ['Campaign Cost', money(summary.cost)],
  ];
  const go = (l: number, s: Segment[]) => router.replace(`${pathname}?lever=${l}&seg=${s.join(',')}`, { scroll: false });
  const toggle = (seg: Segment) => {
    const next = segments.includes(seg) ? segments.filter((s) => s !== seg) : [...segments, seg];
    if (next.length) go(lever, next);
  };

  return (
    <div className="flex flex-col gap-5">
      <PageBanner
        industry={industry}
        brand={bundle.persona.brand}
        title={scenario.navLabel}
        subtitle={
          <>
            Action &amp; Send · step 2 of 2 · {count(summary.units)} {scenario.unitNoun}, {leverLabel} planning case
          </>
        }
        badge={<BannerBadge tone="risk">Investigate</BannerBadge>}
        right={
          <Link
            href={`/${industry}/investigate?lever=${lever}&seg=${segKey}`}
            className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-[13px] text-ink-muted ring-1 ring-white/15 hover:bg-white/10 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" /> Back to plan
          </Link>
        }
      >
        <DecisionRail steps={manualRail(2)} />
      </PageBanner>

      <div className="grid grid-cols-12 items-start gap-5">
        <div className="col-span-8 flex flex-col gap-5">
          <section className="card-surface p-6 animate-rise" style={{ animationDelay: '100ms' }}>
            <SectionHeading
              step="3 · Actions"
              title="Next Best Action Assignment"
              sub={`${count(book.units)} ${scenario.unitNoun} · ${count(reachedOf(bookRules))} assigned${held ? ` · ${count(held.units)} held back (${held.ruleText.toLowerCase()})` : ''}`}
            />
            <NbaLadder rules={bookRules} note={LADDER_NOTE[industry]} />
          </section>

          <section className="card-surface p-6 animate-rise" style={{ animationDelay: '140ms' }}>
            <SectionHeading
              step="4 · Cohort"
              title="Segment Targeting & Payback"
              sub="Toggle segments to include in the campaign"
            />
            <CohortPayback scenario={scenario} levers={bundle.levers} lever={lever} segments={segments} onToggle={toggle} labels={COHORT_LABELS[industry]} />
          </section>

          <section className="card-surface p-6 animate-rise" style={{ animationDelay: '180ms' }}>
            <SectionHeading
              step="Outreach"
              title="Generate Personalised Outreach"
              sub="Cortex AI_COMPLETE · one sample per action level · names masked"
            />
            <MessagePreview
              scenario={scenario}
              messages={runKey === wantKey ? (drafts.data?.messages ?? []) : []}
              runId={runId}
              loading={run.isPending || run.isFetching || drafts.isPending || runKey !== wantKey}
            />
            {(run.error || drafts.error) && (
              <p className="mt-2 text-[12.5px] text-critical">{(run.error ?? drafts.error)?.message}</p>
            )}
          </section>
        </div>

        <aside className="card-surface sticky top-6 col-span-4 p-6 animate-rise" style={{ animationDelay: '220ms' }}>
          <SectionHeading step="5 · Send · Expected impact" title={scenario.campaignName} sub={`${leverLabel} planning case`} className="mb-3" />
          <dl className="divide-y rounded-xl border text-[13.5px]">
            {figures.map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-4 px-4 py-2.5">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-semibold tnum">{value}</dd>
              </div>
            ))}
            <div className="flex items-baseline justify-between gap-4 bg-muted/50 px-4 py-3">
              <dt className="font-semibold">Net Value</dt>
              <dd className={cn('font-display text-[18px] font-bold tnum', summary.net >= 0 ? 'text-success' : 'text-critical')}>{money(summary.net)}</dd>
            </div>
          </dl>

          <button
            type="button"
            disabled={busy || !ready}
            onClick={() => send.mutate()}
            className={cn(
              'mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 py-4 text-[16px] font-semibold text-primary-foreground shadow-lift transition hover:brightness-110 disabled:opacity-80',
              (busy || !ready) && 'cursor-wait',
            )}
          >
            {busy || !ready ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
            {busy ? 'Sending…' : ready ? 'Approve & Send' : 'Building the cohort…'}
          </button>
          <p className="mt-2.5 text-center text-[12.5px] text-muted-foreground">
            Sends {count(reached)} {scenario.sendText} from {scenario.sender}
          </p>
          {send.error && <p className="mt-2 text-center text-[12.5px] text-critical">{send.error.message}</p>}
          <div className="mt-4 flex items-start gap-2 rounded-lg bg-muted px-3 py-2.5 text-[12.5px] text-muted-foreground">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span>
              Consent suppression applied. Every message is logged against the campaign in Snowflake
              {runId && <span className="font-mono"> · {runId}</span>}.
            </span>
          </div>
        </aside>
      </div>
    </div>
  );
}
