/** Shapes of the data the app reads from TEAL_OPS (keys camelised from the views' columns). */

export type IndustryId = 'insurance' | 'automotive' | 'energy';
export const INDUSTRIES: IndustryId[] = ['insurance', 'automotive', 'energy'];
export const isIndustry = (v: unknown): v is IndustryId =>
  typeof v === 'string' && (INDUSTRIES as string[]).includes(v);

export type Segment = 'high' | 'medium' | 'low';
export type ScenarioId = 'haze' | 'flood';

export interface Persona {
  industry: IndustryId;
  sort: number;
  business: string;
  brand: string;
  personaName: string;
  firstName: string;
  personaTitle: string;
  scopeLine: string;
  initials: string;
  tagline: string;
  navLabel: string;
  trendTitle: string;
  trendSub: string;
  trendActualLabel: string;
  siteNoun: string;
}

export interface Kpi {
  kpiId: string;
  sort: number;
  label: string;
  valueText: string;
  deltaText: string;
  deltaDir: 'up' | 'down';
  deltaTone: 'good' | 'bad' | 'neutral';
  compareText: string;
  subText: string;
  spark: number[];
}

export interface TrendPoint {
  date: string;
  actual: number;
  budget: number;
}

export interface Site {
  siteId: string;
  name: string;
  kind: 'cluster' | 'showroom' | 'yard' | 'station';
  lat: number;
  lon: number;
  weight: number;
  hazeRisk: Segment;
  floodRisk: boolean;
}

export interface Scenario {
  scenarioId: ScenarioId;
  mode: 'investigate' | 'agentic';
  navLabel: string;
  title: string;
  shortTitle: string;
  briefKicker: string;
  briefReason: string;
  ruleLine: string;
  triggerText: string;
  effectText: string;
  impactText: string;
  costLabel: string;
  valueKind: 'avoid' | 'capture';
  leverQuestion: string;
  leverHelp: string;
  demoLever: number;
  unitNoun: string;
  eventNoun: string;
  cohortTitle: string;
  recipientKind: string;
  sendText: string;
  sender: string;
  impactEventsLabel: string;
  impactValueLabel: string;
  costItemLabel: string;
  agentReason?: string;
  playbook?: string;
  costLimit?: number;
  campaignName: string;
  campaignTrigger: string;
}

export interface LeverOption {
  scenarioId: ScenarioId;
  leverValue: number;
  leverLabel: string;
  leverNote: string;
  segment: Segment;
  segmentLabel: string;
  segmentRule: string;
  units: number;
  eventsBefore: number;
  eventsAfter: number;
  exposureBefore: number;
  exposureAfter: number;
  campaignCost: number;
  /** Model score cut-off for this segment, and the model that scored it. */
  scoreMin?: number;
  meanP?: number;
  modelName?: string;
  modelVersion?: string;
  /** When the model scored this population (ISO timestamp). */
  scoredAt?: string;
}

/** Next-best-action counts per lever, segment and level, from the model scores. */
export interface PlanLevel {
  scenarioId: ScenarioId;
  leverValue: number;
  segment: Segment;
  level: NbaRule['level'];
  units: number;
  cost: number;
}

export interface ModelCard {
  modelName: string;
  modelVersion: string;
  description: string;
  holdoutAuc: number;
  aucHaze?: number;
  aucFlood?: number;
  trainRows: number;
  topFeatures: { feature: string; importance: number }[];
  trainedAt: string;
}

export interface Stack {
  semanticView: string;
  agent: string;
  advisor: string;
  task: string;
  floodCampaignId: string;
}

export interface NbaRule {
  scenarioId: ScenarioId;
  level: 'L1' | 'L2' | 'L3' | 'X';
  action: string;
  ruleText: string;
  units: number;
  unitText: string;
  icon: string;
  /** Playbook assumption: share of the at-risk value the level removes. */
  effect?: number;
  /** Price per unit (person, vehicle or site). */
  unitCost?: number;
}

export interface Recipient {
  level: string;
  sort: number;
  entityId: string;
  displayName: string;
  firstName: string;
  roleLabel: string;
  channel: string;
  maskedId: string;
  facts: string;
  actions: string;
  subject?: string;
  body?: string;
  model?: string;
  latencyMs?: number;
  /** Set when the example comes from outside the cohort, e.g. "Medium risk, outside this cohort". */
  note?: string;
}

export type StepStage = 'scenario' | 'plan' | 'cohort' | 'actions' | 'message' | 'guardrails' | 'submit';

export interface TraceStep {
  stepNo: number;
  toolName: string;
  stage: StepStage;
  timeLabel: string;
  ms?: number;
  title: string;
  detail: string;
}

export interface RunSummary {
  lever: number;
  units: number;
  eventsBefore: number;
  eventsAfter: number;
  eventsAvoided: number;
  exposureBefore: number;
  exposureAfter: number;
  cost: number;
  netValue: number;
  reached: number;
  heldBack?: number;
}

export interface GuardrailCheck {
  id: string;
  ok: boolean;
  text: string;
}

/** A campaign being prepared, by a manager in Investigate or by Teal Agent. */
export interface Run {
  run: {
    runId: string;
    industry: IndustryId;
    scenarioId: ScenarioId;
    origin: 'Manager' | 'Teal Agent';
    triggerKind: string;
    status: 'running' | 'awaiting_approval' | 'sent' | 'stopped';
    lever?: number;
    segments?: Segment[];
    campaignId?: string;
    summary?: RunSummary;
    guardrails?: { passed: boolean; checks: GuardrailCheck[] };
    responseText?: string;
    startedSgt: string;
    seconds: number;
  };
  steps?: TraceStep[];
  actions?: (NbaRule & { cost: number })[];
  messages?: Recipient[];
}

export interface Brief {
  narrative: string;
  model: string;
  generatedAt?: string;
  generatedSgt?: string;
}

export interface BriefStat {
  sort: number;
  label: string;
  valueText: string;
  subText: string;
  tone: 'good' | 'bad' | 'warn';
}

export interface Signal {
  sort: number;
  source: string;
  text: string;
}

export interface LogEntry {
  sort: number;
  timeLabel: string;
  title: string;
  detail: string;
}

export interface PsiPoint {
  region: string;
  sort: number;
  hourOffset: number;
  psi: number;
}

/** One day of the Plan card's PSI outlook (CORE.PSI_OUTLOOK): most likely value and its low-high range. */
export interface OutlookPoint {
  dayOffset: number;
  psi: number;
  psiLow: number;
  psiHigh: number;
  region: string;
  source: string;
}

export interface FloodWarning {
  district: string;
  lat: number;
  lon: number;
  severity: 'high' | 'medium';
  windowText: string;
  sort: number;
}

/** One model input at one lever value: its share of the score's movement and which way it pushes. */
export interface RiskDriver {
  scenarioId: ScenarioId;
  lever: number;
  feature: string;
  label: string;
  detail: string;
  /** Share of the mean |Shapley value| across the reported inputs at this lever (0-1). */
  share: number;
  /** Mean Shapley value (log-odds): below zero pulls the average score down, above zero pushes it up. */
  meanShap: number;
  direction: 'up' | 'down';
  sampleN: number;
}

export interface Bundle {
  persona: Persona;
  kpis: Kpi[];
  trend: TrendPoint[];
  sites: Site[];
  scenarios: Scenario[];
  levers: LeverOption[];
  nba: NbaRule[];
  planLevels: PlanLevel[];
  model?: ModelCard;
  /** What moves each haze score, from the model's Shapley explanations (TEAL_OPS.ML.RISK_DRIVERS). */
  drivers?: RiskDriver[];
  stack: Stack;
  brief?: Brief;
  briefStats: BriefStat[];
  signals: Signal[];
  overnight: LogEntry[];
  psi: PsiPoint[];
  /** 14-day PSI outlook and the length in days of each past haze, for the Plan card's forecast tile. */
  outlook?: OutlookPoint[];
  hazePast?: number[];
  floods: FloodWarning[];
}

export type CampaignStatus = 'AWAITING_APPROVAL' | 'LIVE' | 'COMPLETED';

export interface Campaign {
  campaignId: string;
  industry: IndustryId;
  scenarioId?: ScenarioId;
  name: string;
  triggerText: string;
  origin: 'Manager' | 'Teal Agent';
  status: CampaignStatus;
  cohortText: string;
  reached: number;
  reachedNoun: string;
  engagementPct?: number;
  expectedValue: number;
  valueToDate?: number;
  actualValue?: number;
  expectedImpact: string;
  actualImpact?: string;
  outcome?: string;
  startedOn?: string;
  endedOn?: string;
  preparedTime?: string;
  approvedBy?: string;
  runId?: string;
}

export interface PersonaCard {
  persona: Persona;
  /** Decisions still open today: the Investigate risk until launched, plus agent campaigns awaiting approval. */
  open: number;
  atStake: number;
}
