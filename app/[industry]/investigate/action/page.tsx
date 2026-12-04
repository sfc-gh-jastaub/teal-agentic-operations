'use client';

import { DecisionRail, manualRail } from '@/components/decision-rail';
import { PageError, PageLoading } from '@/components/page-state';
import { ImpactPanel, MessagePreview, NbaLadder } from '@/components/scenario';
import { BannerBadge, PageBanner } from '@/components/shell/banner';
import { ModelChip, SectionHeading } from '@/components/ui-bits';
import { leverValues, parseSegments, planNba, reachedOf, scenarioOf, summarize } from '@/lib/compute';
import { postJson, useBundle } from '@/lib/hooks';
import { count } from '@/lib/money';
import type { IndustryId, Run } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Loader2, Send, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';

export default function ActionPage() {
  const { industry } = useParams<{ industry: IndustryId }>();
  const { data: bundle, error, refetch } = useBundle(industry);
  const search = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();

  const scenario = bundle ? scenarioOf(bundle, 'investigate') : undefined;
  const values = bundle && scenario ? leverValues(bundle.levers, scenario.scenarioId) : [];
  const lever = values.includes(Number(search.get('lever'))) ? Number(search.get('lever')) : (scenario?.demoLever ?? 7);
  const segments = parseSegments(search.get('seg'));

  // The manager's run: same BUILD_COHORT and ASSIGN_ACTIONS tools the agent uses, then Cortex drafts.
  const run = useQuery({
    queryKey: ['manager-run', industry, lever, segments.join(',')],
    queryFn: () => postJson<Run>('/api/runs', { industry, lever, segments }),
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
  const leverLabel = bundle.levers.find((l) => l.scenarioId === scenario.scenarioId && l.leverValue === lever)?.leverLabel;
  const ready = Boolean(runId);
  const busy = send.isPending || send.isSuccess;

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
            href={`/${industry}/investigate?lever=${lever}&seg=${segments.join(',')}`}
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
          <section className="card-surface p-6 animate-rise" style={{ animationDelay: '80ms' }}>
            <SectionHeading
              step="4 · Actions"
              title={`Next best action for each of the ${count(summary.units)} ${scenario.unitNoun}`}
              sub={`${count(reached)} ${scenario.unitNoun} get an action; the rest are held back by the suppression rule.`}
              right={<ModelChip name={bundle.model?.modelName} version={bundle.model?.modelVersion} />}
            />
            <NbaLadder rules={rules} />
          </section>

          <section className="card-surface p-6 animate-rise" style={{ animationDelay: '160ms' }}>
            <SectionHeading
              step="Message"
              title="Example message, written for one person"
              sub={`Each ${scenario.recipientKind.toLowerCase()} gets a message built from what we know about them.`}
            />
            <MessagePreview
              scenario={scenario}
              messages={drafts.data?.messages ?? []}
              runId={runId}
              loading={run.isPending || drafts.isPending}
            />
            {(run.error || drafts.error) && (
              <p className="mt-2 text-[12.5px] text-critical">{(run.error ?? drafts.error)?.message}</p>
            )}
          </section>
        </div>

        <aside className="card-surface sticky top-6 col-span-4 p-6 animate-rise" style={{ animationDelay: '220ms' }}>
          <SectionHeading step="Expected impact" title={scenario.campaignName} sub={`${leverLabel} planning case · ${count(summary.units)} ${scenario.unitNoun}`} />
          <ImpactPanel scenario={scenario} summary={summary} />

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
