'use client';

import { agentRail, DecisionRail, liveRail } from '@/components/decision-rail';
import { PageError, PageLoading } from '@/components/page-state';
import { CohortPanel, ImpactPanel, LeverCards, MessagePreview, NbaLadder, ScenarioChain } from '@/components/scenario';
import { BannerBadge, PageBanner } from '@/components/shell/banner';
import { ModelChip, Pill } from '@/components/ui-bits';
import type { AgentEvent } from '@/lib/agent-stream';
import { scenarioOf, summarize, summaryOfRun } from '@/lib/compute';
import { bundleKey, campaignsKey, postJson, runKey, streamPost, useBundle, useCampaigns, useRun } from '@/lib/hooks';
import { SAMPLE } from '@/lib/sample';
import type { IndustryId, StepStage, TraceStep } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, CheckCircle2, ChevronDown, Loader2, Lock, Play, Quote, ShieldCheck, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

const STAGE_LABEL: Record<StepStage, string> = {
  scenario: 'Scenario',
  plan: 'Plan',
  cohort: 'Cohort',
  actions: 'Actions',
  message: 'Message',
  guardrails: 'Guardrails',
  submit: 'Submit',
};

const TOOL_STAGE: Record<string, StepStage> = {
  get_risk_signals: 'scenario',
  score_exposure: 'plan',
  build_cohort: 'cohort',
  assign_actions: 'actions',
  draft_messages: 'message',
  check_guardrails: 'guardrails',
  submit_for_approval: 'submit',
};

const TRIGGER_LABEL: Record<string, string> = {
  scheduled: 'scheduled morning run',
  setup: 'morning routine',
  live: 'live run from the app',
};

interface LiveStep {
  tool: string;
  stage: StepStage;
  done: boolean;
  ok: boolean;
  t0: number;
  ms?: number;
  title?: string;
  detail?: string;
}

interface Live {
  runId?: string;
  started: number;
  status: string;
  steps: LiveStep[];
  text: string;
  finished: boolean;
  error?: string;
  /** Static sample: seconds the recorded live run took. */
  recorded?: number;
}

export default function AgentReviewPage() {
  const { industry, id } = useParams<{ industry: IndustryId; id: string }>();
  const { data: bundle, error, refetch } = useBundle(industry);
  const { data: campaigns } = useCampaigns(industry);
  const campaign = campaigns?.find((c) => c.campaignId === id);
  // After a live run, show that run straight away (the campaign list catches up a moment later).
  const [shownRunId, setShownRunId] = useState<string | undefined>(undefined);
  const { data: run, isPending: runPending } = useRun(shownRunId ?? campaign?.runId);
  const router = useRouter();
  const qc = useQueryClient();
  const [open, setOpen] = useState<StepStage | null>('plan');
  const [live, setLive] = useState<Live | null>(null);
  const abort = useRef<AbortController | null>(null);

  const approve = useMutation({
    mutationFn: () => postJson(`/api/campaigns/${industry}/${id}/approve`, { approver: bundle?.persona.personaName }),
    onSuccess: () => router.push(`/${industry}/hub?approved=${id}`),
  });

  async function watchLive() {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setOpen(null);
    setLive({ started: Date.now(), status: 'Starting Teal Agent…', steps: [], text: '', finished: false });
    const onEvent = (e: AgentEvent) =>
      setLive((l) => {
        if (!l) return l;
        switch (e.type) {
          case 'run':
            return { ...l, runId: e.runId };
          case 'replay':
            return { ...l, recorded: e.seconds };
          case 'status':
            return { ...l, status: e.message };
          case 'tool': {
            if (!TOOL_STAGE[e.name]) return l;
            return { ...l, steps: [...l.steps, { tool: e.name, stage: TOOL_STAGE[e.name], done: false, ok: true, t0: Date.now() }] };
          }
          case 'result': {
            let i = l.steps.length - 1;
            while (i >= 0 && (l.steps[i].tool !== e.name || l.steps[i].done)) i--;
            if (i < 0) return l;
            const steps = [...l.steps];
            const ms = e.seconds != null ? e.seconds * 1000 : Date.now() - steps[i].t0;
            steps[i] = { ...steps[i], done: true, ok: e.ok, ms, title: e.step?.title, detail: e.step?.detail };
            return { ...l, steps };
          }
          case 'text':
            return { ...l, text: l.text + e.delta };
          case 'final':
            return { ...l, text: e.text || l.text, finished: true };
          case 'error':
            return { ...l, error: e.message, finished: true };
          default:
            return l;
        }
      });
    try {
      await streamPost('/api/agent/run', { industry }, onEvent, ctl.signal);
    } catch (e) {
      if (!ctl.signal.aborted) setLive((l) => l && { ...l, error: e instanceof Error ? e.message : 'The run stopped', finished: true });
    } finally {
      setLive((l) => l && { ...l, finished: true });
      await qc.invalidateQueries({ queryKey: campaignsKey(industry) });
      await qc.invalidateQueries({ queryKey: bundleKey(industry) });
      await qc.invalidateQueries({ queryKey: ['personas'] });
    }
  }

  if (error) return <PageError message={error.message} onRetry={() => refetch()} />;
  if (!bundle || !campaigns) return <PageLoading />;
  if (!campaign) return <PageError message="That campaign is not in the Hub. Reset the demo to restore it." />;
  if (campaign.runId && runPending && !live) return <PageLoading />;

  const scenario = scenarioOf(bundle, 'agentic');
  const r = run?.run;
  const lever = r?.lever ?? scenario.demoLever;
  const segments = r?.segments?.length ? r.segments : (['high'] as const);
  const summary = r?.summary ? summaryOfRun(r.summary) : summarize(bundle.levers, scenario.scenarioId, lever, [...segments]);
  const steps: TraceStep[] = run?.steps ?? [];
  const time = (stage: StepStage) => steps.find((t) => t.stage === stage)?.timeLabel.slice(0, 5) ?? '';
  const isLive = campaign.status === 'LIVE';
  const running = Boolean(live && !live.finished);
  const busy = approve.isPending || approve.isSuccess;
  const checks = r?.guardrails?.checks.filter((c) => c.id !== 'send') ?? [];
  const sendCheck = r?.guardrails?.checks.find((c) => c.id === 'send');
  const liveDone = live?.steps.filter((s) => s.done).map((s) => s.stage) ?? [];
  const liveActive = live?.steps.find((s) => !s.done)?.stage;

  const body: Partial<Record<StepStage, React.ReactNode>> = {
    scenario: <ScenarioChain scenario={scenario} levers={bundle.levers} lever={lever} />,
    plan: <LeverCards scenario={scenario} levers={bundle.levers} lever={lever} readOnly />,
    cohort: <CohortPanel scenario={scenario} levers={bundle.levers} lever={lever} segments={[...segments]} readOnly />,
    actions: run?.actions ? <NbaLadder rules={run.actions} /> : undefined,
    message: run?.messages ? <MessagePreview scenario={scenario} messages={run.messages} runId={r?.runId} /> : undefined,
  };

  return (
    <div className="flex flex-col gap-5">
      <PageBanner
        industry={industry}
        brand={bundle.persona.brand}
        title={`Agent Review · ${campaign.name}`}
        subtitle={
          running
            ? `${SAMPLE ? 'Replaying a recorded Teal Agent run' : 'Teal Agent is working live'} · ${live?.status}`
            : r
              ? `Prepared by Teal Agent · ${r.startedSgt.slice(11, 16)} SGT, ${r.startedSgt.slice(0, 10)} · ${TRIGGER_LABEL[r.triggerKind] ?? 'manual run'}`
              : 'Prepared by Teal Agent'
        }
        badge={
          <BannerBadge tone={isLive ? 'brand' : 'ai'}>
            {running ? (SAMPLE ? 'Replay' : 'Running live') : isLive ? 'Approved · live' : 'Awaiting approval'}
          </BannerBadge>
        }
        right={
          !isLive && (
            <button
              type="button"
              onClick={watchLive}
              disabled={running}
              className="flex items-center gap-1.5 rounded-lg bg-white/10 px-3.5 py-2 text-[13px] font-semibold text-white ring-1 ring-white/20 transition hover:bg-white/15 disabled:opacity-70"
            >
              {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              {running ? (SAMPLE ? 'Replaying…' : 'Agent running…') : SAMPLE ? 'Replay the live run' : 'Watch it run live'}
            </button>
          )
        }
      >
        <DecisionRail
          steps={
            live
              ? liveRail(liveDone, liveActive)
              : agentRail([time('scenario'), time('plan'), time('cohort'), time('actions')]).map((s, i) =>
                  isLive && i === 4 ? { ...s, state: 'done', sub: `Approved by ${bundle.persona.firstName}` } : s,
                )
          }
        />
      </PageBanner>

      <div className="grid grid-cols-12 items-start gap-5">
        <section className="card-surface col-span-8 p-6 animate-rise" style={{ animationDelay: '80ms' }}>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-[19px] font-semibold">What the agent did</h2>
              <p className="text-[13.5px] text-muted-foreground">
                {live
                  ? SAMPLE
                    ? 'A recorded live run, replayed faster. Each step is a stored-procedure tool the Cortex Agent chose to call, with its recorded time.'
                    : 'Each step is a stored-procedure tool the Cortex Agent chose to call, streamed as it happens.'
                  : 'Every step is a real tool call, logged in Snowflake. Open one to see the same screen you use.'}
              </p>
            </div>
            <Pill tone="ai">
              <Bot className="h-3 w-3" />
              {live ? `${liveDone.length} of 7 tools · ${Math.round((Date.now() - live.started) / 1000)} s` : `${steps.length} tool calls · ${r?.seconds ?? 0} s`}
            </Pill>
          </div>

          {live ? (
            <LiveTrace live={live} modelName={bundle.model?.modelName} />
          ) : (
            <ol className="relative flex flex-col gap-2.5 before:absolute before:bottom-6 before:left-[19px] before:top-6 before:w-px before:bg-ai/25">
              {steps.map((t, i) => {
                const expandable = Boolean(body[t.stage]);
                const isOpen = open === t.stage;
                return (
                  <li key={t.stepNo} className="relative animate-rise" style={{ animationDelay: `${120 + i * 70}ms` }}>
                    <button
                      type="button"
                      disabled={!expandable}
                      onClick={() => setOpen(isOpen ? null : t.stage)}
                      aria-expanded={expandable ? isOpen : undefined}
                      className={cn(
                        'flex w-full items-start gap-4 rounded-xl border bg-card p-3.5 pr-4 text-left transition',
                        expandable && 'hover:border-ai/40 hover:shadow-card',
                        isOpen && 'border-ai/40 bg-ai-soft/30',
                      )}
                    >
                      <span className="relative z-10 grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#29b5e8] text-[#03161a]">
                        {t.stage === 'guardrails' ? <ShieldCheck className="h-5 w-5" /> : <Check className="h-5 w-5" strokeWidth={3} />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2">
                          <span className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-ai">{STAGE_LABEL[t.stage]}</span>
                          <span className="font-mono text-[12px] text-muted-foreground">{t.timeLabel}</span>
                          <span className="font-mono text-[11.5px] text-muted-foreground/80">
                            {t.toolName}() · {((t.ms ?? 0) / 1000).toFixed(1)}s
                          </span>
                        </span>
                        <span className="mt-0.5 block text-[15px] font-semibold">{t.title}</span>
                        <span className="mt-0.5 block text-[13.5px] text-muted-foreground">{t.detail}</span>
                      </span>
                      {expandable && (
                        <span className="mt-2 flex shrink-0 items-center gap-1 text-[12.5px] font-semibold text-ai">
                          {isOpen ? 'Hide' : 'View'}
                          <ChevronDown className={cn('h-4 w-4 transition', isOpen && 'rotate-180')} />
                        </span>
                      )}
                    </button>
                    {isOpen && body[t.stage] && (
                      <div className="ml-14 mt-2.5 rounded-xl border border-dashed border-ai/30 bg-muted/40 p-4 animate-in fade-in slide-in-from-top-1">
                        <div className="mb-3 flex items-center gap-2 text-[12px] font-semibold text-ai">
                          <Lock className="h-3.5 w-3.5" /> Read-only · filled in by Teal Agent
                        </div>
                        {body[t.stage]}
                      </div>
                    )}
                  </li>
                );
              })}
              {!steps.length && (
                <li className="rounded-xl border border-dashed p-5 text-center text-[13.5px] text-muted-foreground">
                  No trace for this campaign yet. Press <span className="font-semibold">Watch it run live</span> to have Teal Agent prepare it now.
                </li>
              )}
            </ol>
          )}

          {(live ? live.text : r?.responseText) && (
            <figure className="mt-4 flex gap-3 rounded-xl border border-ai/25 bg-ai-soft/30 p-4">
              <Quote className="mt-0.5 h-4 w-4 shrink-0 text-ai" />
              <div>
                <blockquote className="text-[14px] leading-relaxed">{live ? live.text : r?.responseText}</blockquote>
                <figcaption className="mt-1.5 text-[12px] text-muted-foreground">
                  Teal Agent&apos;s summary · Cortex Agent {bundle.stack.agent}
                </figcaption>
              </div>
            </figure>
          )}
          {live?.error && <p className="mt-3 text-[13px] text-critical">{live.error}</p>}
          {live?.finished && !live.error && (
            <div className="mt-3 flex items-center justify-between rounded-lg bg-success/10 px-4 py-2.5 text-[13.5px]">
              <span className="flex items-center gap-2 font-semibold text-success">
                <CheckCircle2 className="h-4 w-4" />
                {live.recorded
                  ? `Replay finished · the live run took ${Math.round(live.recorded)} s`
                  : `Finished in ${Math.round((Date.now() - live.started) / 1000)} s`}{' '}
                · stopped before sending
              </span>
              <button
                type="button"
                onClick={async () => {
                  await qc.invalidateQueries({ queryKey: runKey(live.runId) });
                  setShownRunId(live.runId);
                  setLive(null);
                  setOpen('plan');
                }}
                className="font-semibold text-ai hover:underline"
              >
                Show the full trace
              </button>
            </div>
          )}
        </section>

        <aside className={cn('sticky top-6 col-span-4 flex flex-col gap-5 transition-opacity', running && 'pointer-events-none opacity-45')}>
          {running && (
            <div className="rounded-lg bg-ai-soft px-3 py-2 text-[12.5px] font-semibold text-ai">
              Showing the previous proposal until this run finishes
            </div>
          )}
          <section className="card-surface p-6 animate-rise" style={{ animationDelay: '140ms' }}>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-[17px] font-semibold">Guardrails</h2>
              <ModelChip name={bundle.model?.modelName} version={bundle.model?.modelVersion} auc={bundle.model?.holdoutAuc} />
            </div>
            <ul className="mt-3 space-y-2.5">
              {checks.map((g) => (
                <li key={g.id} className="flex items-start gap-2.5 text-[13.5px]">
                  {g.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-critical" />}
                  {g.text}
                </li>
              ))}
              <li className="flex items-start gap-2.5 text-[13.5px] font-semibold">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#d97706]" />
                {sendCheck?.text ?? 'Stopped before sending: needs your approval'}
              </li>
            </ul>
          </section>

          <section className="card-surface p-6 animate-rise" style={{ animationDelay: '200ms' }}>
            <ImpactPanel scenario={scenario} summary={summary} compact />
            {isLive ? (
              <Link
                href={`/${industry}/hub`}
                className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-success px-6 py-4 text-[16px] font-semibold text-white"
              >
                <CheckCircle2 className="h-5 w-5" /> Approved · view in Hub
              </Link>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy || running}
                  onClick={() => approve.mutate()}
                  className={cn(
                    'mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 py-4 text-[16px] font-semibold text-primary-foreground shadow-lift transition hover:brightness-110 animate-glow disabled:opacity-70',
                    busy && 'cursor-wait',
                  )}
                >
                  {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" strokeWidth={3} />}
                  {busy ? 'Approving…' : 'Approve'}
                </button>
                <p className="mt-2.5 text-center text-[12.5px] text-muted-foreground">
                  The only step the agent can&apos;t do is send. Approving sends {campaign.reached.toLocaleString('en-SG')} {scenario.sendText}.
                </p>
                {approve.error && <p className="mt-2 text-center text-[12.5px] text-critical">{approve.error.message}</p>}
                <Link href={`/${industry}/hub`} className="mt-3 block text-center text-[13px] font-medium text-muted-foreground hover:text-foreground">
                  Not now
                </Link>
              </>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

const RUNNING_TEXT: Record<string, (model?: string) => string> = {
  get_risk_signals: () => 'Reading the flood warnings and the playbook…',
  score_exposure: (m) => `Re-scoring everyone with ${m?.split('.').at(-1) ?? 'the risk model'} at 1, 3 and 6 hours…`,
  build_cohort: () => 'Selecting the cohort for the high case…',
  assign_actions: () => 'Applying the next-best-action policy and pricing it…',
  draft_messages: () => 'Cortex is drafting messages for real cohort members…',
  check_guardrails: () => 'Checking the playbook guardrails…',
  submit_for_approval: () => 'Submitting to the Hub for your approval…',
};

function LiveTrace({ live, modelName }: { live: Live; modelName?: string }) {
  return (
    <ol className="relative flex flex-col gap-2.5 before:absolute before:bottom-6 before:left-[19px] before:top-6 before:w-px before:bg-ai/25">
      {live.steps.map((s, i) => (
        <li key={`${s.tool}-${i}`} className="relative flex items-start gap-4 rounded-xl border bg-card p-3.5 pr-4 animate-rise">
          <span
            className={cn(
              'relative z-10 grid h-10 w-10 shrink-0 place-items-center rounded-full',
              s.done ? (s.ok ? 'bg-[#29b5e8] text-[#03161a]' : 'bg-critical text-white') : 'bg-ai-soft text-ai',
            )}
          >
            {!s.done ? <Loader2 className="h-5 w-5 animate-spin" /> : s.ok ? <Check className="h-5 w-5" strokeWidth={3} /> : <XCircle className="h-5 w-5" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2">
              <span className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-ai">{STAGE_LABEL[s.stage]}</span>
              <span className="font-mono text-[11.5px] text-muted-foreground/80">
                {s.tool}(){s.ms ? ` · ${(s.ms / 1000).toFixed(1)}s` : ''}
              </span>
            </span>
            <span className={cn('mt-0.5 block text-[15px] font-semibold', !s.done && 'animate-pulse')}>
              {s.title ?? RUNNING_TEXT[s.tool]?.(modelName) ?? 'Working…'}
            </span>
            {s.detail && <span className="mt-0.5 block text-[13.5px] text-muted-foreground">{s.detail}</span>}
          </span>
        </li>
      ))}
      {!live.finished && (
        <li className="relative flex items-center gap-4 rounded-xl border border-dashed border-ai/30 p-3.5 text-[13.5px] text-ai">
          <span className="relative z-10 grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ai-soft">
            <Bot className="h-5 w-5 animate-pulse" />
          </span>
          {live.status}
        </li>
      )}
    </ol>
  );
}
