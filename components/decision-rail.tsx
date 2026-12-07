'use client';

/**
 * The decision loop every scenario runs: Scenario · Plan · Cohort · Actions · Send.
 * On Investigate the manager fills it in; on Agent Review the agent has already ticked the
 * first four, with its timestamps, and Send is always left for the human.
 */
import { cn } from '@/lib/utils';
import { Bot, Check, UserRound } from 'lucide-react';

export type RailState = 'done' | 'agent' | 'current' | 'todo' | 'you';

export interface RailStep {
  label: string;
  sub: string;
  state: RailState;
}

export const RAIL_LABELS = ['Scenario', 'Plan', 'Cohort', 'Actions', 'Send'] as const;

export function DecisionRail({ steps }: { steps: RailStep[] }) {
  return (
    <ol className="grid grid-cols-5 gap-0 rounded-xl bg-white/[0.06] p-2 ring-1 ring-white/10" aria-label="Decision loop">
      {steps.map((s, i) => (
        <li key={s.label} className="relative flex items-center gap-3 px-3 py-2">
          {i > 0 && (
            <span
              className={cn(
                'absolute left-0 top-1/2 h-px w-3 -translate-x-1/2',
                s.state === 'todo' ? 'bg-white/15' : 'bg-brand/60',
              )}
            />
          )}
          <span
            className={cn(
              'grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-bold',
              s.state === 'done' && 'bg-brand text-ink',
              s.state === 'agent' && 'bg-[#29b5e8] text-ink',
              s.state === 'current' && 'bg-white text-ink ring-4 ring-brand/30',
              s.state === 'todo' && 'bg-white/10 text-ink-muted',
              s.state === 'you' && 'bg-[#fbbf24] text-ink animate-glow',
            )}
          >
            {s.state === 'done' ? (
              <Check className="h-4 w-4" strokeWidth={3} />
            ) : s.state === 'agent' ? (
              <Bot className="h-4 w-4" />
            ) : s.state === 'you' ? (
              <UserRound className="h-4 w-4" />
            ) : (
              i + 1
            )}
          </span>
          <div className="min-w-0">
            <div className={cn('text-[14px] font-semibold', s.state === 'todo' ? 'text-ink-muted' : 'text-white')}>{s.label}</div>
            <div
              className={cn(
                'line-clamp-2 text-[12px] leading-tight',
                s.state === 'agent' ? 'font-mono text-[#9fe0f7]' : s.state === 'you' ? 'font-semibold text-[#fcd34d]' : 'text-ink-muted',
              )}
            >
              {s.sub}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

/**
 * Investigate runs the loop in the order a manager decides it: the next best action picks one action per
 * person, then the manager switches on the risk groups that pay back. (The agent builds its cohort first.)
 * Page 1 is Scenario and Plan; page 2 is Actions and Cohort, then Send.
 */
const MANUAL_STEPS = [
  ['Scenario', 'Haze trigger'],
  ['Plan', 'Duration and cost'],
  ['Actions', 'One per person'],
  ['Cohort', 'Who gets them and payback'],
  ['Send', 'Impact and approval'],
] as const;

export function manualRail(page: 1 | 2): RailStep[] {
  return MANUAL_STEPS.map(([label, sub], i) => ({
    label,
    sub,
    state: page === 1 ? (i < 2 ? 'current' : 'todo') : i < 2 ? 'done' : i < 4 ? 'current' : 'you',
  }));
}

export function agentRail(times: string[]): RailStep[] {
  return RAIL_LABELS.map((label, i) =>
    i < 4
      ? { label, sub: times[i] ? `${times[i]} · Teal Agent` : 'Teal Agent', state: 'agent' as const }
      : { label, sub: 'Needs you', state: 'you' as const },
  );
}

/** While the agent is running live: ticked as each stage's tool returns. */
export function liveRail(done: string[], active?: string): RailStep[] {
  const stages = ['scenario', 'plan', 'cohort', 'actions'];
  return RAIL_LABELS.map((label, i) => {
    if (i === 4) return { label, sub: done.includes('submit') ? 'Needs you' : 'Waiting', state: done.includes('submit') ? 'you' : 'todo' };
    const st = stages[i];
    if (done.includes(st)) return { label, sub: 'Teal Agent · done', state: 'agent' as const };
    if (active === st) return { label, sub: 'Working…', state: 'current' as const };
    return { label, sub: 'Queued', state: 'todo' as const };
  });
}
