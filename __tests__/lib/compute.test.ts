import { describe, expect, it } from 'vitest';
import { pct, planNba, reachedOf, summarize, summaryOfRun } from '../../lib/compute';
import { money } from '../../lib/money';
import type { LeverOption, NbaRule, PlanLevel, Scenario } from '../../lib/types';

// Insurance haze at 7 days, in the shape TEAL_OPS.AI.PLAN_OPTIONS returns.
const lever = (segment: LeverOption['segment'], units: number, eb: number, ea: number, xb: number, xa: number, cost: number): LeverOption => ({
  scenarioId: 'haze',
  leverValue: 7,
  leverLabel: '7 days',
  leverNote: 'Planning case',
  segment,
  segmentLabel: segment,
  segmentRule: '',
  units,
  eventsBefore: eb,
  eventsAfter: ea,
  exposureBefore: xb,
  exposureAfter: xa,
  campaignCost: cost,
});
const levers = [
  lever('high', 31000, 620, 430, 4_000_000, 2_760_000, 190_000),
  lever('medium', 64000, 170, 136, 1_100_000, 880_000, 120_000),
  lever('low', 325000, 46, 43, 300_000, 280_000, 170_000),
];
const rule = (level: NbaRule['level']): NbaRule => ({ scenarioId: 'haze', level, action: '', ruleText: '', units: 0, unitText: '', icon: '' });
const nba = [rule('L1'), rule('L2'), rule('L3'), rule('X')];
const pl = (segment: PlanLevel['segment'], level: PlanLevel['level'], units: number): PlanLevel => ({
  scenarioId: 'haze',
  leverValue: 7,
  segment,
  level,
  units,
  cost: 0,
});
const planLevels = [
  pl('high', 'L1', 17560), pl('high', 'L2', 9800), pl('high', 'L3', 2400), pl('high', 'X', 1240),
  pl('medium', 'L1', 50000), pl('medium', 'X', 2000),
  { ...pl('high', 'L1', 999), leverValue: 14 },
];
const scenario = { scenarioId: 'haze', demoLever: 7 } as Scenario;

describe('demo arithmetic', () => {
  it('matches the design numbers for the high-risk cohort', () => {
    const s = summarize(levers, 'haze', 7, ['high']);
    expect(money(s.before)).toBe('S$4.0M');
    expect(s.eventsAvoided).toBe(190);
    expect(money(s.net)).toBe('S$1.05M');
  });

  it('counts the action ladder from the model-scored plan levels', () => {
    const high = planNba(nba, planLevels, scenario, 7, ['high']);
    expect(high.map((r) => r.units)).toEqual([17560, 9800, 2400, 1240]);
    expect(reachedOf(high)).toBe(29760);
    const wide = planNba(nba, planLevels, scenario, 7, ['high', 'medium']);
    expect(wide.find((r) => r.level === 'L1')!.units).toBe(67560);
    expect(wide.find((r) => r.level === 'X')!.units).toBe(3240);
  });

  it('turns a run summary into the impact panel numbers', () => {
    const s = summaryOfRun({ units: 12403, eventsBefore: 299, eventsAfter: 189, exposureBefore: 2_527_000, exposureAfter: 1_601_000, cost: 37_000 });
    expect(s.eventsAvoided).toBe(110);
    expect(money(s.net)).toBe('S$889k');
  });

  it('formats money and scores the way the slides do', () => {
    expect(money(185_000)).toBe('S$185k');
    expect(money(2_670_000)).toBe('S$2.67M');
    expect(money(7_500_000)).toBe('S$7.5M');
    expect(pct(0.0039)).toBe('0.39%');
    expect(pct(0.25)).toBe('25%');
  });
});
