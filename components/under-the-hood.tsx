'use client';

/** "Under the hood": the real Snowflake objects behind the business on screen. */
import { SAMPLE } from '@/lib/sample';
import type { Bundle } from '@/lib/types';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Bot, CalendarClock, Cpu, Database, MessagesSquare, Sparkles, Wrench, X } from 'lucide-react';

const TOOLS = [
  ['get_risk_signals', 'PSI forecast, flood warnings and the playbook'],
  ['score_exposure', 'Re-scores the population with the registered model'],
  ['build_cohort', 'Selects the cohort at a lever value and segments'],
  ['assign_actions', 'Applies the next-best-action policy and prices it'],
  ['draft_messages', 'Cortex AI_COMPLETE drafts for real cohort members'],
  ['check_guardrails', 'Playbook, cost limit, high case, consent'],
  ['submit_for_approval', 'Hub status Awaiting approval; never sends'],
] as const;

export function UnderTheHood({ open, onOpenChange, bundle }: { open: boolean; onOpenChange: (v: boolean) => void; bundle: Bundle }) {
  const m = bundle.model;
  const { semanticView, agent, advisor, task } = bundle.stack;
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[#03161a]/45 backdrop-blur-[6px] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          className="glass-light fixed right-4 top-4 bottom-4 z-50 flex w-[min(560px,94vw)] flex-col overflow-hidden rounded-2xl shadow-lift data-[state=open]:animate-in data-[state=open]:slide-in-from-right-8"
          aria-describedby={undefined}
        >
          <div className="h-[3px] w-full bg-gradient-to-r from-[#14b8a6] via-[#29b5e8] to-[#14b8a6]" />
          <div className="flex items-center gap-3 border-b px-6 py-3.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-[#29b5e8] to-[#0b6fa4] text-white">
              <Cpu className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="text-[14.5px] font-semibold">Under the hood · {bundle.persona.brand}</DialogPrimitive.Title>
              <div className="text-[12.5px] text-muted-foreground">Everything here runs inside Snowflake, in TEAL_OPS</div>
            </div>
            <DialogPrimitive.Close className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label="Close">
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-5">
            <Block icon={Cpu} title="Risk model · Snowflake Model Registry" name={m ? `${m.modelName} ${m.modelVersion}` : '—'}>
              {m && (
                <>
                  <p>{m.description}</p>
                  <p className="mt-1.5">
                    XGBoost trained in a Snowflake Python procedure on {m.trainRows.toLocaleString('en-SG')} rows of past haze and flood
                    episodes. Holdout AUC <b>{m.holdoutAuc.toFixed(3)}</b>
                    {m.aucHaze ? ` (haze ${m.aucHaze.toFixed(2)}, flood ${m.aucFlood?.toFixed(2)})` : ''}. Scenario and lever are features, so
                    &ldquo;what if 14 days?&rdquo; is a re-score through <span className="font-mono">MODEL(...)!PREDICT_PROBA</span>.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {m.topFeatures.slice(0, 5).map((f) => (
                      <span key={f.feature} className="rounded-md bg-secondary px-2 py-0.5 font-mono text-[11.5px]">
                        {f.feature} {Math.round(f.importance * 100)}%
                      </span>
                    ))}
                  </div>
                </>
              )}
            </Block>

            <Block icon={Database} title="Semantic view" name={semanticView}>
              Entities, daily facts, model risk scores, campaigns and weather, with metrics such as loss ratio and exposure. The
              dashboard KPIs are computed through it with <span className="font-mono">SEMANTIC_VIEW()</span>, and Cortex Analyst answers Ask
              from the same definitions.
            </Block>

            <Block icon={Bot} title="Cortex Agent · operations" name={agent}>
              Runs the flood playbook end to end by calling seven stored-procedure tools, and stops at Awaiting approval. It has no tool that
              sends: only Approve does.
              <ul className="mt-2 space-y-1">
                {TOOLS.map(([t, d]) => (
                  <li key={t} className="flex gap-2 text-[12.5px]">
                    <Wrench className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ai" />
                    <span>
                      <span className="font-mono">{t}</span> <span className="text-muted-foreground">· {d}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Block>

            <Block icon={MessagesSquare} title="Cortex Agent · Ask" name={advisor}>
              Read-only. Answers questions with Cortex Analyst text-to-SQL over the three semantic views.
            </Block>

            <Block icon={CalendarClock} title="Morning routine · Snowflake task" name={task}>
              06:00 Singapore time: re-score every population, refresh plans and KPIs, write the brief, then run Teal Agent for each business.
              Created suspended for the demo;{' '}
              {SAMPLE
                ? 'in the live app, Watch it run live starts the same agent on demand. This sample replays one of those runs.'
                : 'Watch it run live starts the same agent on demand.'}
            </Block>

            <Block icon={Sparkles} title="Cortex AI functions" name="AI_COMPLETE">
              claude-sonnet-4-5 writes the morning brief; claude-haiku-4-5 drafts and redrafts messages for real cohort members; Teal Agent
              orchestrates with claude-sonnet-4-5.
            </Block>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function Block({ icon: Icon, title, name, children }: { icon: typeof Cpu; title: string; name: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card/80 px-4 py-3.5">
      <div className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        <Icon className="h-3.5 w-3.5 text-ai" /> {title}
      </div>
      <div className="mt-1 font-mono text-[13.5px] font-semibold">{name}</div>
      <div className="mt-1.5 text-[13px] leading-relaxed text-foreground/85">{children}</div>
    </section>
  );
}
