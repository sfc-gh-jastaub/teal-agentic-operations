'use client';

import { briefPoints } from '@/lib/compute';
import { AiChip, Pill } from '@/components/ui-bits';
import type { AgentEvent } from '@/lib/agent-stream';
import SUGGESTIONS_JSON from '@/lib/ask-suggestions.json';
import { streamPost } from '@/lib/hooks';
import { demoDateLong, money } from '@/lib/money';
import { SAMPLE } from '@/lib/sample';
import type { Bundle, Campaign, IndustryId } from '@/lib/types';
import { cn } from '@/lib/utils';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ArrowRight, Bot, CheckCircle2, Code2, Database, Loader2, Search, SendHorizontal, Sparkles, X } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';

export function BriefModal({
  open,
  onOpenChange,
  industry,
  bundle,
  agentCampaign,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  industry: IndustryId;
  bundle: Bundle;
  agentCampaign?: Campaign;
}) {
  const p = bundle.persona;
  const investigate = bundle.scenarios.find((s) => s.mode === 'investigate')!;
  const agentic = bundle.scenarios.find((s) => s.mode === 'agentic')!;
  const approved = agentCampaign?.status === 'LIVE';
  const pending = approved ? 1 : 2;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[#03161a]/45 backdrop-blur-[6px] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          className="glass-light fixed left-1/2 top-1/2 z-50 flex max-h-[92vh] w-[min(1040px,94vw)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl shadow-lift data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
          aria-describedby={undefined}
        >
          <div className="h-[3px] w-full bg-gradient-to-r from-[#14b8a6] via-[#29b5e8] to-[#14b8a6]" />
          <div className="flex items-center gap-3 border-b px-6 py-3.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-[#29b5e8] to-[#0b6fa4] text-white">
              <Sparkles className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="text-[14.5px] font-semibold">Teal Advisor · Morning brief</DialogPrimitive.Title>
              <div className="text-[12.5px] text-muted-foreground">
                {demoDateLong()}
                {bundle.brief?.generatedSgt ? ` · written ${bundle.brief.generatedSgt} SGT` : ''}
              </div>
            </div>
            <DialogPrimitive.Close className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label="Close brief">
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-6 pt-5">
            <h2 className="font-display text-[28px] font-semibold leading-tight">
              Good morning, {p.firstName}. {pending === 2 ? 'Two things need you today.' : 'One thing still needs you.'}
            </h2>
            {bundle.brief?.narrative ? (
              <ul className="mt-3 flex max-w-[860px] flex-col gap-2">
                {briefPoints(bundle.brief.narrative).map((t) => (
                  <li key={t} className="flex gap-2.5 text-[15.5px] leading-snug text-foreground/90">
                    <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                    {t}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2.5 text-[15.5px] text-muted-foreground">The brief is being written.</p>
            )}
            <div className="mt-2">
              <AiChip model={bundle.brief?.model} label="Written by Cortex AI_COMPLETE" />
            </div>

            <div className="mt-5 grid grid-cols-4 gap-3">
              {bundle.briefStats.map((s, i) => (
                <div key={s.sort} className="rounded-xl border bg-card/70 px-4 py-3 animate-rise" style={{ animationDelay: `${80 + i * 60}ms` }}>
                  <div className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{s.label}</div>
                  <div className="mt-1 font-display text-[28px] font-semibold leading-none tnum">{s.valueText}</div>
                  <div className={cn('mt-1 text-[12.5px] font-medium', s.tone === 'bad' ? 'text-critical' : s.tone === 'warn' ? 'text-warning' : 'text-success')}>
                    {s.subText}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 text-[11.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Needs your decision</div>
            <div className="mt-2 grid grid-cols-2 gap-4">
              <DecisionCard
                kicker={<Pill tone="risk"><Search className="h-3 w-3" /> Investigate</Pill>}
                title={investigate.title}
                reason={investigate.briefReason}
                rule={investigate.ruleLine}
                meta={`Sized by ${bundle.model?.modelName.split('.').at(-1) ?? 'the risk model'} · needs a judgement call`}
                action={
                  <Link
                    href={`/${industry}/investigate`}
                    onClick={() => onOpenChange(false)}
                    className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-[14px] font-semibold text-primary-foreground shadow-card transition hover:brightness-110"
                  >
                    Investigate <ArrowRight className="h-4 w-4" />
                  </Link>
                }
              />
              <DecisionCard
                tone="ai"
                kicker={<Pill tone="ai"><Bot className="h-3 w-3" /> Approve agentic campaign</Pill>}
                title={agentic.title}
                reason={agentic.briefReason}
                rule={agentCampaign ? `Matches ${agentic.playbook} · ${money(agentCampaign.expectedValue)} net expected` : agentic.ruleLine}
                meta={agentCampaign?.preparedTime ? `Prepared by Teal Agent at ${agentCampaign.preparedTime}` : 'Prepared by Teal Agent'}
                action={
                  approved ? (
                    <span className="inline-flex items-center gap-2 text-[14px] font-semibold text-success">
                      <CheckCircle2 className="h-4 w-4" /> Approved · live
                    </span>
                  ) : (
                    <Link
                      href={agentCampaign ? `/${industry}/review/${agentCampaign.campaignId}` : `/${industry}/hub`}
                      onClick={() => onOpenChange(false)}
                      className="inline-flex items-center gap-2 rounded-lg bg-ai px-5 py-2.5 text-[14px] font-semibold text-white shadow-card transition hover:brightness-110 dark:text-[#03161a]"
                    >
                      Review &amp; approve <ArrowRight className="h-4 w-4" />
                    </Link>
                  )
                }
              />
            </div>

            <div className="mt-6 text-[11.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Signals behind the brief</div>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              {bundle.signals.map((s) => (
                <div key={s.sort} className="rounded-xl border bg-card px-3.5 py-2.5 text-[13.5px] leading-snug shadow-card">
                  <span className="font-semibold text-primary">{s.source}</span>
                  <span className="text-foreground"> · {s.text}</span>
                </div>
              ))}
            </div>
          </div>

          <AskBar industry={industry} bundle={bundle} />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function DecisionCard({
  kicker,
  title,
  reason,
  rule,
  meta,
  action,
  tone,
}: {
  kicker: React.ReactNode;
  title: string;
  reason: string;
  rule: string;
  meta: string;
  action: React.ReactNode;
  tone?: 'ai';
}) {
  return (
    <div
      className={cn(
        'flex flex-col rounded-xl border bg-card px-5 py-4 shadow-card',
        tone === 'ai' && 'border-ai/30 bg-gradient-to-br from-card to-ai-soft/60',
      )}
    >
      <div>{kicker}</div>
      <h3 className="mt-2.5 font-display text-[18px] font-semibold leading-snug">{title}</h3>
      <p className="mt-1 text-[13.5px] leading-relaxed text-muted-foreground">{reason}</p>
      <div className="mt-2.5 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-foreground/70">{rule}</div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <span className="text-[12.5px] text-muted-foreground">{meta}</span>
        {action}
      </div>
    </div>
  );
}

// Shared with scripts/capture-sample.mjs, which records these answers for the static sample.
const SUGGESTIONS: Record<IndustryId, string[]> = SUGGESTIONS_JSON;

interface Answer {
  status: string;
  text: string;
  sql?: string;
  done: boolean;
  error?: string;
  ms: number;
  /** Static sample: the recorded answer's seconds, and the recorded question it came from if not this one. */
  recorded?: number;
  closest?: string;
}

/** "Ask about your business": TEAL_ADVISOR, a read-only Cortex Agent using Cortex Analyst on the semantic view. */
function AskBar({ industry, bundle }: { industry: IndustryId; bundle: Bundle }) {
  const [q, setQ] = useState('');
  const [a, setA] = useState<Answer | null>(null);
  const [showSql, setShowSql] = useState(false);
  const ctl = useRef<AbortController | null>(null);
  const sv = bundle.stack.semanticView.split('.').at(-1);
  const pending = Boolean(a && !a.done);

  async function submit(question: string) {
    if (question.trim().length < 3 || pending) return;
    setQ(question);
    setShowSql(false);
    ctl.current?.abort();
    const c = new AbortController();
    ctl.current = c;
    const t0 = Date.now();
    setA({ status: 'Teal Advisor is reading the question…', text: '', done: false, ms: 0 });
    const onEvent = (e: AgentEvent) =>
      setA((cur) => {
        if (!cur) return cur;
        if (e.type === 'replay') return { ...cur, recorded: e.seconds, closest: e.question };
        if (e.type === 'status') return { ...cur, status: e.message };
        if (e.type === 'tool') return { ...cur, status: e.name.endsWith('_analyst') ? `Cortex Analyst is querying ${sv}…` : 'Running the SQL in Snowflake…' };
        if (e.type === 'result' && e.sql) return { ...cur, sql: e.sql };
        if (e.type === 'text') return { ...cur, text: cur.text + e.delta };
        if (e.type === 'final') return { ...cur, text: e.text || cur.text, done: true, ms: Date.now() - t0 };
        if (e.type === 'error') return { ...cur, error: e.message, done: true, ms: Date.now() - t0 };
        return cur;
      });
    try {
      await streamPost('/api/ask', { industry, question }, onEvent, c.signal);
    } catch (e) {
      if (!c.signal.aborted) setA((cur) => cur && { ...cur, error: e instanceof Error ? e.message : 'No answer', done: true });
    } finally {
      setA((cur) => cur && { ...cur, done: true, ms: cur.ms || Date.now() - t0 });
    }
  }

  return (
    <div className="border-t bg-muted/60 px-6 py-4">
      {a && (
        <div className="mb-3 rounded-xl border bg-card px-4 py-3 text-[14px] leading-relaxed">
          {a.error ? (
            <span className="text-critical">{a.error}</span>
          ) : a.text ? (
            <p>{a.text}</p>
          ) : (
            <span className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-ai" /> {a.status}
            </span>
          )}
          {a.done && !a.error && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <AiChip
                label={SAMPLE ? 'Sample AI response · Teal Advisor' : 'Teal Advisor · Cortex Analyst'}
                model={`${sv} · ${a.recorded != null ? `recorded in ${a.recorded.toFixed(1)}` : (a.ms / 1000).toFixed(1)}s`}
              />
              {a.sql && (
                <button
                  type="button"
                  onClick={() => setShowSql((v) => !v)}
                  className="flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold text-muted-foreground hover:border-ai/50 hover:text-ai"
                >
                  <Code2 className="h-3 w-3" /> {showSql ? 'Hide SQL' : 'Show SQL'}
                </button>
              )}
            </div>
          )}
          {a.done && a.closest && (
            <p className="mt-2 text-[12.5px] text-muted-foreground">
              The sample answers the suggested questions. This is the recorded answer to &ldquo;{a.closest}&rdquo;
            </p>
          )}
          {showSql && a.sql && (
            <pre className="mt-2 max-h-44 overflow-auto rounded-lg bg-ink px-3 py-2 font-mono text-[11.5px] leading-relaxed text-[#cdeff3]">
              {a.sql.replace(/\s*\/\* Generated by Cortex \*\/;?/, '')}
            </pre>
          )}
        </div>
      )}
      {!a && (
        <div className="mb-2.5 flex flex-wrap gap-2">
          {SUGGESTIONS[industry].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => submit(s)}
              className="flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-[12.5px] text-foreground/80 transition hover:border-ai/50 hover:text-ai"
            >
              <Sparkles className="h-3 w-3 text-ai" /> {s}
            </button>
          ))}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(q);
        }}
        className="flex items-center gap-2"
      >
        <label htmlFor="ask" className="sr-only">Ask about your business</label>
        <span className="hidden items-center gap-1.5 whitespace-nowrap text-[12px] text-muted-foreground xl:flex">
          <Database className="h-3.5 w-3.5 text-ai" /> {sv}
        </span>
        <input
          id="ask"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ask about your business…"
          className="h-11 flex-1 rounded-xl border bg-card px-4 text-[14px] outline-none placeholder:text-muted-foreground focus:border-ai/60 focus:ring-2 focus:ring-ai/20"
        />
        <button
          type="submit"
          disabled={pending}
          aria-label="Ask"
          className="grid h-11 w-11 place-items-center rounded-xl bg-ink text-white transition hover:bg-ink-3 disabled:opacity-60"
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizontal className="h-4 w-4" />}
        </button>
      </form>
    </div>
  );
}
