'use client';

/**
 * The static sample (docs/try/, built with NEXT_PUBLIC_SAMPLE=true): every API call the browser makes is
 * answered here from public/sample/, which scripts/capture-sample.mjs recorded from the live app.
 *
 *   Reads      bundles, campaigns, personas and runs, as the live routes returned them
 *   AI         Teal Agent runs and Teal Advisor answers replay the recorded events, sped up; redrafts and
 *              drafts are the recorded Cortex output
 *   Decisions  Send, Approve and Reset change this browser's copy only (localStorage)
 */
import type { AgentEvent } from './agent-stream';
import { planNba, reachedOf, scenarioOf, summarize } from './compute';
import type { Bundle, Campaign, IndustryId, PersonaCard, Run, Segment } from './types';
import { INDUSTRIES } from './types';

export const SAMPLE = process.env.NEXT_PUBLIC_SAMPLE === 'true';
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
/** The guide page that sits one level above the sample on GitHub Pages. */
export const GUIDE_URL = `${BASE_PATH.replace(/\/try\/?$/, '')}/`;
/** Singapore date the sample was captured on (YYYY-MM-DD); the app shows it as "today". */
export const DEMO_DATE = process.env.NEXT_PUBLIC_DEMO_DATE;

/** A recorded run lasts ~80 s and an answer ~10 s; replay them in about this long. */
const AGENT_REPLAY_MS = 30_000;
const ASK_REPLAY_MS = 6_000;

interface Recorded {
  seconds: number;
  events: { t: number; e: AgentEvent }[];
}
type AgentRecording = Recorded & { runId: string };
type AskRecording = Recorded & { question: string };
type Draft = { subject: string; body: string; model: string; latencyMs: number };

const CODE: Record<string, IndustryId> = { INS: 'insurance', AUT: 'automotive', ENE: 'energy' };
const industryOfRun = (runId: string) => CODE[runId.split('-')[1] ?? ''];

const cache = new Map<string, Promise<unknown>>();
function fixture<T>(name: string): Promise<T> {
  if (!cache.has(name)) {
    cache.set(
      name,
      fetch(`${BASE_PATH}/sample/${name}`).then((r) => {
        if (!r.ok) throw new Error(`The sample has no ${name}`);
        return r.json();
      }),
    );
  }
  return cache.get(name) as Promise<T>;
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });
}

/* ---------------- This browser's decisions ---------------- */

const STATE_KEY = 'teal-sample-v1';
/** Campaigns this browser launched or approved, newest first, per business. */
type State = Partial<Record<IndustryId, Campaign[]>>;

function readState(): State {
  try {
    return JSON.parse(localStorage.getItem(STATE_KEY) ?? '{}') as State;
  } catch {
    return {};
  }
}

function writeCampaign(industry: IndustryId, c: Campaign) {
  const s = readState();
  s[industry] = [c, ...(s[industry] ?? []).filter((x) => x.campaignId !== c.campaignId)];
  localStorage.setItem(STATE_KEY, JSON.stringify(s));
}

function resetState(target: IndustryId | 'all') {
  const s = readState();
  if (target === 'all') localStorage.removeItem(STATE_KEY);
  else {
    delete s[target];
    localStorage.setItem(STATE_KEY, JSON.stringify(s));
  }
}

/** Same order as the live route (latest change first). */
async function campaignsOf(industry: IndustryId): Promise<Campaign[]> {
  const base = await fixture<Campaign[]>(`campaigns-${industry}.json`);
  const mine = readState()[industry] ?? [];
  return [...mine, ...base.filter((c) => !mine.some((m) => m.campaignId === c.campaignId))];
}

/* ---------------- Requests ---------------- */

const num = (v: number) => Math.round(v).toLocaleString('en-US');

async function managerRun(industry: IndustryId): Promise<Run> {
  return fixture<Run>(`manager-run-${industry}.json`);
}

async function loadRun(runId: string): Promise<Run> {
  const industry = industryOfRun(runId);
  if (industry) {
    const manager = await managerRun(industry);
    if (manager.run.runId === runId) return manager;
  }
  return fixture<Run>(`run-${runId}.json`);
}

/** SEND_CAMPAIGN for a manager's run: the same row the procedure writes, built from the same plan. */
async function sendManagerRun(industry: IndustryId, run: Run, body: { approver?: string; lever?: number; segments?: Segment[] }) {
  const bundle = await fixture<Bundle>(`bundle-${industry}.json`);
  const scenario = scenarioOf(bundle, 'investigate');
  const lever = Number(body.lever ?? run.run.lever ?? scenario.demoLever);
  const segments = body.segments?.length ? body.segments : (run.run.segments ?? ['high']);
  const s = summarize(bundle.levers, scenario.scenarioId, lever, segments);
  const reached = reachedOf(planNba(bundle.nba, bundle.planLevels, scenario, lever, segments));
  const options = bundle.levers.filter((l) => l.scenarioId === scenario.scenarioId && l.leverValue === lever);
  const segText = [...new Set(options.filter((o) => segments.includes(o.segment)).map((o) => o.segmentLabel.toLowerCase()))].join(' + ');
  const campaignId = run.run.campaignId ?? `${industry.slice(0, 3).toUpperCase()}-HAZE-MGR`;
  writeCampaign(industry, {
    campaignId,
    industry,
    scenarioId: scenario.scenarioId,
    name: scenario.campaignName,
    triggerText: `${scenario.campaignTrigger} · ${options[0]?.leverLabel ?? lever} planning case`,
    origin: 'Manager',
    status: 'LIVE',
    cohortText: `${num(s.units)} ${scenario.unitNoun}, ${segText}`,
    reached,
    reachedNoun: scenario.unitNoun,
    expectedValue: s.net,
    valueToDate: 0,
    expectedImpact: `${num(s.eventsAvoided)} ${scenario.eventNoun} ${scenario.valueKind === 'avoid' ? 'avoided' : 'captured'}`,
    startedOn: DEMO_DATE,
    approvedBy: body.approver,
    runId: run.run.runId,
  });
  return { campaignId, reached };
}

async function approve(industry: IndustryId, id: string, approver?: string) {
  const c = (await campaignsOf(industry)).find((x) => x.campaignId === id);
  if (!c?.runId) throw new Error('That campaign has no prepared run. Reset the demo.');
  writeCampaign(industry, { ...c, status: 'LIVE', approvedBy: approver, engagementPct: undefined, valueToDate: 0, startedOn: DEMO_DATE });
  return { campaignId: id, reached: c.reached };
}

/** The live route's OPEN: agent campaigns awaiting approval, plus the haze decision until a manager launches it. */
async function personas(): Promise<PersonaCard[]> {
  const cards = await fixture<PersonaCard[]>('personas.json');
  return Promise.all(
    cards.map(async (card) => {
      const list = await campaignsOf(card.persona.industry);
      const awaiting = list.filter((c) => c.status === 'AWAITING_APPROVAL').length;
      const launched = list.some((c) => c.origin === 'Manager' && c.scenarioId);
      return { ...card, open: awaiting + (launched ? 0 : 1) };
    }),
  );
}

const asIndustry = (v: unknown): IndustryId => {
  if (!INDUSTRIES.includes(v as IndustryId)) throw new Error('Unknown business');
  return v as IndustryId;
};

/** The JSON routes, answered from the sample. Same shapes and errors as app/api. */
export async function sampleJson<T>(url: string, init?: RequestInit): Promise<T> {
  const method = init?.method ?? 'GET';
  const body = (init?.body ? JSON.parse(String(init.body)) : {}) as Record<string, unknown>;
  const path = url.replace(/^\/api\//, '').split('/');
  const [head, a, b, c] = path;

  if (method === 'GET') {
    if (head === 'personas') return (await personas()) as T;
    if (head === 'bundle') return fixture<T>(`bundle-${asIndustry(a)}.json`);
    if (head === 'campaigns') return (await campaignsOf(asIndustry(a))) as T;
    if (head === 'runs' && a) return (await loadRun(a)) as T;
  } else if (head === 'runs' && !a) {
    // The manager's run: the recorded cohort and drafts, for the lever and segments picked here.
    const industry = asIndustry(body.industry);
    const run = await managerRun(industry);
    await wait(1200);
    const { messages: _drafted, ...rest } = run;
    return { ...rest, run: { ...run.run, lever: Number(body.lever), segments: body.segments as Segment[] } } as T;
  } else if (head === 'runs' && b === 'draft') {
    await wait(2500);
    return (await loadRun(a)) as T;
  } else if (head === 'runs' && b === 'redraft') {
    const drafts = await fixture<Record<string, Record<string, Draft>>>(`redrafts-${industryOfRun(a)}.json`);
    const d = drafts[a]?.[String(body.level)];
    if (!d) throw new Error('No recorded redraft for that message');
    await wait(Math.min(d.latencyMs, 3500));
    return d as T;
  } else if (head === 'runs' && b === 'send') {
    const run = await loadRun(a);
    await wait(800);
    return (await sendManagerRun(industryOfRun(a), run, body as never)) as T;
  } else if (head === 'campaigns' && c === 'approve') {
    await wait(800);
    return (await approve(asIndustry(a), b, body.approver as string | undefined)) as T;
  } else if (head === 'reset') {
    resetState(body.industry === 'all' ? 'all' : asIndustry(body.industry));
    await wait(500);
    return { reset: body.industry } as T;
  }
  throw new Error('That is not part of the static sample');
}

/* ---------------- Replayed AI ---------------- */

async function replay(rec: Recorded, targetMs: number, onEvent: (e: AgentEvent) => void, signal?: AbortSignal) {
  const total = rec.events.at(-1)?.t ?? 0;
  const k = total > targetMs ? targetMs / total : 1;
  const started = Date.now();
  const toolAt = new Map<string, number>();
  for (const { t, e } of rec.events) {
    const due = t * k - (Date.now() - started);
    if (due > 0) await wait(due, signal);
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    // Tool timings shown are the recorded ones, not the sped-up replay.
    if (e.type === 'tool') toolAt.set(e.name, t);
    if (e.type === 'result' && toolAt.has(e.name)) onEvent({ ...e, seconds: (t - toolAt.get(e.name)!) / 1000 });
    else onEvent(e);
  }
}

const STOP = new Set('a an and are as at be by do does for from has have how in is it of on or our the to we what which who will with'.split(' '));
const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w)));

/** The recorded answer to this question, or the closest recorded one. */
function closest(answers: AskRecording[], question: string): { rec: AskRecording; exact: boolean } {
  const q = words(question);
  let best = answers[0];
  let score = -1;
  for (const a of answers) {
    const w = words(a.question);
    const shared = [...q].filter((x) => w.has(x)).length;
    const s = shared / (new Set([...q, ...w]).size || 1);
    if (s > score) [best, score] = [a, s];
  }
  return { rec: best, exact: best.question.trim().toLowerCase() === question.trim().toLowerCase() };
}

/** The SSE routes, replayed from the recordings. Emits one `replay` event first. */
export async function sampleStream(url: string, payload: unknown, onEvent: (e: AgentEvent) => void, signal?: AbortSignal) {
  const body = payload as { industry?: unknown; question?: string };
  const industry = asIndustry(body.industry);
  if (url === '/api/agent/run') {
    const rec = await fixture<AgentRecording>(`agent-run-${industry}.json`);
    onEvent({ type: 'replay', seconds: rec.seconds });
    await replay(rec, AGENT_REPLAY_MS, onEvent, signal);
    return;
  }
  if (url === '/api/ask') {
    const { rec, exact } = closest(await fixture<AskRecording[]>(`ask-${industry}.json`), body.question ?? '');
    onEvent({ type: 'replay', seconds: rec.seconds, question: exact ? undefined : rec.question });
    await replay(rec, ASK_REPLAY_MS, onEvent, signal);
    return;
  }
  throw new Error('That is not part of the static sample');
}
