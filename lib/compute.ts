/**
 * The demo's arithmetic, shared by the pages and the launch route so every screen agrees.
 * Page 1 sizes the problem (cohort and cost of doing nothing); Page 2 solves it (actions,
 * impact, net value).
 */
import type { Bundle, LeverOption, NbaRule, PlanLevel, Scenario, ScenarioId, Segment } from './types';

export const SEGMENTS: Segment[] = ['high', 'medium', 'low'];

export function scenarioOf(bundle: Bundle, mode: 'investigate' | 'agentic'): Scenario {
  const s = bundle.scenarios.find((x) => x.mode === mode);
  if (!s) throw new Error(`No ${mode} scenario`);
  return s;
}

export function leverValues(levers: LeverOption[], scenarioId: ScenarioId): number[] {
  return [...new Set(levers.filter((l) => l.scenarioId === scenarioId).map((l) => l.leverValue))].sort(
    (a, b) => a - b,
  );
}

export function optionsAt(levers: LeverOption[], scenarioId: ScenarioId, lever: number): LeverOption[] {
  return SEGMENTS.map((seg) =>
    levers.find((l) => l.scenarioId === scenarioId && l.leverValue === lever && l.segment === seg),
  ).filter((x): x is LeverOption => Boolean(x));
}

export interface CohortSummary {
  units: number;
  eventsBefore: number;
  eventsAfter: number;
  before: number;
  after: number;
  cost: number;
  eventsAvoided: number;
  valueAvoided: number;
  net: number;
}

export function summarize(
  levers: LeverOption[],
  scenarioId: ScenarioId,
  lever: number,
  segments: Segment[],
): CohortSummary {
  const rows = optionsAt(levers, scenarioId, lever).filter((o) => segments.includes(o.segment));
  const sum = (f: (o: LeverOption) => number) => rows.reduce((acc, o) => acc + f(o), 0);
  const before = sum((o) => o.exposureBefore);
  const after = sum((o) => o.exposureAfter);
  const cost = sum((o) => o.campaignCost);
  const eventsBefore = sum((o) => o.eventsBefore);
  const eventsAfter = sum((o) => o.eventsAfter);
  return {
    units: sum((o) => o.units),
    eventsBefore,
    eventsAfter,
    before,
    after,
    cost,
    eventsAvoided: eventsBefore - eventsAfter,
    valueAvoided: before - after,
    net: before - after - cost,
  };
}

/**
 * The action ladder for the chosen lever and segments: the policy's actions with the counts the
 * NBA rules gave the model-scored population (TEAL_OPS.AI.PLAN_LEVELS). Same numbers the
 * agent's assign_actions tool produces for that cohort.
 */
export function planNba(
  nba: NbaRule[],
  planLevels: PlanLevel[],
  scenario: Scenario,
  lever: number,
  segments: Segment[],
): NbaRule[] {
  const rows = planLevels.filter(
    (p) => p.scenarioId === scenario.scenarioId && p.leverValue === lever && segments.includes(p.segment),
  );
  return nba
    .filter((r) => r.scenarioId === scenario.scenarioId)
    .sort((a, b) => a.level.localeCompare(b.level))
    .map((r) => ({ ...r, units: rows.filter((p) => p.level === r.level).reduce((a, p) => a + p.units, 0) }));
}

/** People (or sites) who actually get an action: every level except the suppression row. */
export function reachedOf(rules: NbaRule[]): number {
  return rules.filter((r) => r.level !== 'X').reduce((acc, r) => acc + r.units, 0);
}

export function parseSegments(v: string | null | undefined): Segment[] {
  const out = (v ?? 'high').split(',').filter((s): s is Segment => (SEGMENTS as string[]).includes(s));
  return out.length ? out : ['high'];
}

/** A run's summary in the shape the impact panel uses. */
export function summaryOfRun(s: {
  units: number;
  eventsBefore: number;
  eventsAfter: number;
  exposureBefore: number;
  exposureAfter: number;
  cost: number;
}): CohortSummary {
  return {
    units: s.units,
    eventsBefore: s.eventsBefore,
    eventsAfter: s.eventsAfter,
    before: s.exposureBefore,
    after: s.exposureAfter,
    cost: s.cost,
    eventsAvoided: s.eventsBefore - s.eventsAfter,
    valueAvoided: s.exposureBefore - s.exposureAfter,
    net: s.exposureBefore - s.exposureAfter - s.cost,
  };
}

/** "0.40%" for small probabilities, "25%" for large ones. */
export function pct(p: number): string {
  return p < 0.1 ? `${(p * 100).toFixed(2)}%` : `${Math.round(p * 100)}%`;
}

/** The morning brief as bullet points: "- " lines from the prompt, or sentences for an older paragraph brief. */
export function briefPoints(narrative?: string): string[] {
  if (!narrative) return [];
  const lines = narrative.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.some((l) => l.startsWith('- '))) return lines.map((l) => l.replace(/^-\s+/, ''));
  return narrative.split(/(?<=[.!?])\s+(?=[A-Z])/).map((t) => t.trim()).filter(Boolean);
}
