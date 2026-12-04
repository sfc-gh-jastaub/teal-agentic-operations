/**
 * Server-side reads and writes against TEAL_OPS. Import from route handlers only.
 * Every query binds user input; identifiers are fixed strings.
 *
 *   CORE  app state (personas, campaigns, runs and their steps)
 *   AI    agent tools, plans, semantic views and the Cortex Agents
 *   ML    the registered risk models and their scores
 */
import { isSarError } from '@snowflake/sar-sdk';
import { snowflake } from './snowflake';
import type { Bundle, Campaign, IndustryId, PersonaCard, Run, Segment } from './types';

const DB = 'TEAL_OPS.CORE';
const AI = 'TEAL_OPS.AI';
export const LIVE_MODEL = 'claude-haiku-4-5';

function camel(key: string): string {
  return key.toLowerCase().replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
}

/** Deep-convert the view's UPPER_SNAKE keys to camelCase. */
function camelize<T>(value: unknown): T {
  if (Array.isArray(value)) return value.map((v) => camelize(v)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [camel(k), camelize(v)]),
    ) as T;
  }
  return value as T;
}

function parse(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw ?? null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

async function json<T>(sql: string, binds: (string | number | null)[] = []): Promise<T> {
  const { rows } = await snowflake.query(sql, { binds });
  return camelize<T>(parse((rows[0] as Record<string, unknown> | undefined)?.J));
}

/** CALL a procedure that returns VARIANT/VARCHAR and give back its (camelised) value. */
async function call<T>(sql: string, binds: (string | number | null)[] = []): Promise<T> {
  // Native format: a procedure that returns an OBJECT comes back as one, not as JSON text.
  const { rows } = await snowflake.query(sql, { binds, format: 'native' });
  const row = rows[0] as Record<string, unknown> | undefined;
  const value = row ? Object.values(row)[0] : null;
  return camelize<T>(parse(value));
}

export async function loadBundle(industry: IndustryId): Promise<Bundle | null> {
  const cached = await json<Bundle | null>(
    `SELECT TO_JSON(BUNDLE) AS J FROM ${DB}.BUNDLE_CACHE
     WHERE INDUSTRY = ? AND CACHED_ON = CONVERT_TIMEZONE('Asia/Singapore', CURRENT_TIMESTAMP())::DATE`,
    [industry],
  );
  if (cached) return cached;
  refreshBundles();
  return json<Bundle | null>(`SELECT TO_JSON(BUNDLE) AS J FROM ${DB}.BUNDLE_V WHERE INDUSTRY = ?`, [industry]);
}

/** Re-materialise the bundles in the background; the next page load picks them up. */
function refreshBundles(): void {
  snowflake.query(`CALL ${DB}.REFRESH_BUNDLES()`).catch((e) => console.error('[bundle-cache]', e));
}

export async function refreshBundlesNow(): Promise<void> {
  await snowflake.query(`CALL ${DB}.REFRESH_BUNDLES()`);
}

export async function loadCampaigns(industry: IndustryId): Promise<Campaign[]> {
  const rows = await json<Campaign[] | null>(
    `SELECT TO_JSON(ARRAY_AGG(OBJECT_CONSTRUCT(*)) WITHIN GROUP (ORDER BY UPDATED_AT DESC, STARTED_ON DESC NULLS FIRST)) AS J
     FROM ${DB}.CAMPAIGNS WHERE INDUSTRY = ?`,
    [industry],
  );
  return rows ?? [];
}

export async function loadPersonaCards(): Promise<PersonaCard[]> {
  const rows = await json<PersonaCard[] | null>(
    `SELECT TO_JSON(ARRAY_AGG(OBJECT_CONSTRUCT('PERSONA', OBJECT_CONSTRUCT(p.*),
              'OPEN', NVL(c.N, 0) + IFF(NVL(m.N, 0) = 0, 1, 0), 'AT_STAKE', NVL(l.V, 0)))
                    WITHIN GROUP (ORDER BY p.SORT)) AS J
     FROM ${DB}.PERSONAS p
     LEFT JOIN (SELECT INDUSTRY, COUNT(*) N FROM ${DB}.CAMPAIGNS WHERE STATUS = 'AWAITING_APPROVAL' GROUP BY 1) c USING (INDUSTRY)
     LEFT JOIN (SELECT INDUSTRY, COUNT(*) N FROM ${DB}.CAMPAIGNS WHERE ORIGIN = 'Manager' AND SCENARIO_ID IS NOT NULL GROUP BY 1) m USING (INDUSTRY)
     LEFT JOIN (SELECT l.INDUSTRY, SUM(l.EXPOSURE_BEFORE) V FROM ${AI}.PLAN_OPTIONS l
                JOIN ${DB}.SCENARIOS s ON s.INDUSTRY = l.INDUSTRY AND s.SCENARIO_ID = l.SCENARIO_ID AND s.DEMO_LEVER = l.LEVER_VALUE
                WHERE l.SEGMENT = 'high' GROUP BY 1) l USING (INDUSTRY)`,
  );
  return rows ?? [];
}

/* ---------------- Runs: one campaign being prepared, by a manager or by Teal Agent ---------------- */

export async function loadRun(runId: string): Promise<Run | null> {
  return json<Run | null>(
    `SELECT TO_JSON(OBJECT_CONSTRUCT(
        'RUN', (SELECT OBJECT_INSERT(OBJECT_INSERT(OBJECT_CONSTRUCT(r.*),
                         'STARTED_SGT', TO_CHAR(CONVERT_TIMEZONE('Asia/Singapore', r.STARTED_AT), 'YYYY-MM-DD HH24:MI:SS')),
                         'SECONDS', DATEDIFF(second, r.STARTED_AT, NVL(r.FINISHED_AT, CURRENT_TIMESTAMP())))
                FROM ${DB}.AGENT_RUNS r WHERE r.RUN_ID = ?),
        'STEPS', (SELECT ARRAY_AGG(OBJECT_CONSTRUCT('STEP_NO', STEP_NO, 'TOOL_NAME', TOOL_NAME, 'STAGE', STAGE, 'TITLE', TITLE, 'DETAIL', DETAIL,
                         'TIME_LABEL', TO_CHAR(CONVERT_TIMEZONE('Asia/Singapore', STARTED_AT), 'HH24:MI:SS'),
                         'MS', DATEDIFF(millisecond, STARTED_AT, FINISHED_AT))) WITHIN GROUP (ORDER BY STEP_NO)
                  FROM ${DB}.AGENT_STEPS WHERE RUN_ID = ?),
        'ACTIONS', (SELECT ARRAY_AGG(OBJECT_CONSTRUCT(*)) WITHIN GROUP (ORDER BY LEVEL) FROM ${DB}.RUN_ACTIONS WHERE RUN_ID = ?),
        'MESSAGES', (SELECT ARRAY_AGG(OBJECT_CONSTRUCT(*)) WITHIN GROUP (ORDER BY SORT) FROM ${DB}.RUN_MESSAGES WHERE RUN_ID = ?)
      )) AS J`,
    [runId, runId, runId, runId],
  ).then((r) => (r && (r as unknown as { run?: unknown }).run ? r : null));
}

/** Investigate, page 2: the manager's run, built with the same tools the agent uses. */
export async function startManagerRun(industry: IndustryId, lever: number, segments: Segment[]): Promise<string> {
  const runId = await call<string>(`CALL ${AI}.START_RUN(?, 'haze', 'Manager', 'manual')`, [industry]);
  if (!runId) throw new Error('Could not open a run');
  await call(`CALL ${AI}.BUILD_COHORT(?, ?, ?)`, [runId, lever, segments.join(',')]);
  await call(`CALL ${AI}.ASSIGN_ACTIONS(?)`, [runId]);
  return runId;
}

export async function draftRunMessages(runId: string): Promise<unknown> {
  return call(`CALL ${AI}.DRAFT_MESSAGES(?)`, [runId]);
}

/** Human approval: the only path that sends. Returns the live campaign id. */
export async function sendRun(runId: string, approver: string): Promise<{ campaignId: string; reached: number }> {
  const r = await call<{ campaignId?: string; reached?: number; error?: string }>(`CALL ${AI}.SEND_CAMPAIGN(?, ?)`, [runId, approver]);
  if (!r?.campaignId) throw new Error(r?.error ?? 'Send failed');
  return { campaignId: r.campaignId, reached: Number(r.reached ?? 0) };
}

export async function runOfCampaign(industry: IndustryId, campaignId: string): Promise<string | null> {
  const { rows } = await snowflake.query(`SELECT RUN_ID FROM ${DB}.CAMPAIGNS WHERE INDUSTRY = ? AND CAMPAIGN_ID = ?`, {
    binds: [industry, campaignId],
  });
  return ((rows[0] as Record<string, unknown> | undefined)?.RUN_ID as string | null) ?? null;
}

export async function startAgentRun(industry: IndustryId): Promise<{ runId: string; brand: string }> {
  const runId = await call<string>(`CALL ${AI}.START_RUN(?, 'flood', 'Teal Agent', 'live')`, [industry]);
  const { rows } = await snowflake.query(`SELECT BRAND FROM ${DB}.PERSONAS WHERE INDUSTRY = ?`, { binds: [industry] });
  return { runId, brand: String((rows[0] as Record<string, unknown> | undefined)?.BRAND ?? 'Teal') };
}

export async function finishRun(runId: string, responseText: string): Promise<void> {
  await snowflake.query(`CALL ${AI}.FINISH_RUN(?, ?)`, { binds: [runId, responseText.slice(0, 4000)] });
}

export async function resetDemo(industry: IndustryId | 'all'): Promise<void> {
  await snowflake.query(`CALL ${DB}.RESET_DEMO(?)`, { binds: [industry] });
}

export interface Draft {
  subject: string;
  body: string;
  model: string;
  latencyMs: number;
}

/** Redraft one example message live with Cortex AI_COMPLETE from the run's real cohort member. Not stored. */
export async function redraftLive(runId: string, level: string): Promise<Draft> {
  const t0 = Date.now();
  const res = await snowflake.query(
    `SELECT TO_JSON(AI_COMPLETE(
        model => '${LIVE_MODEL}',
        prompt => PROMPT,
        model_parameters => {'temperature': 0.7},
        response_format => {'type': 'json', 'schema': {'type': 'object',
          'properties': {'subject': {'type': 'string'}, 'body': {'type': 'string'}}, 'required': ['subject', 'body']}}
      )) AS J
     FROM ${AI}.RUN_EXEMPLARS_V WHERE RUN_ID = ? AND LEVEL = ?`,
    { binds: [runId, level] },
  );
  const raw = (res.rows[0] as Record<string, unknown> | undefined)?.J;
  if (typeof raw !== 'string') throw new Error('No draft returned');
  const parsed = JSON.parse(raw) as { subject?: string; body?: string };
  return { subject: parsed.subject ?? '', body: parsed.body ?? '', model: LIVE_MODEL, latencyMs: Date.now() - t0 };
}

/* ---------------- Cortex Agents over REST (streamed) ---------------- */

export const AGENT = { db: 'TEAL_OPS', schema: 'AI', ops: 'TEAL_AGENT', advisor: 'TEAL_ADVISOR' } as const;

/** POST /agents/{name}:run with stream=true. The caller reads the SSE body. */
export async function runAgent(name: string, text: string, signal?: AbortSignal): Promise<Response> {
  const res = await snowflake.fetch(`/api/v2/databases/${AGENT.db}/schemas/${AGENT.schema}/agents/${name}:run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify({ messages: [{ role: 'user', content: [{ type: 'text', text }] }], stream: true }),
    timeoutMs: 8 * 60_000,
    signal,
  });
  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Agent ${name} returned ${res.status}: ${detail.slice(0, 300)}`);
  }
  return res;
}

/** Map a failure to a plain message for the browser; the full error goes to the server log. */
export function errorResponse(where: string, e: unknown): Response {
  console.error(new Date().toISOString(), `[${where}]`, e);
  const code = isSarError(e) ? e.details.errorCode : undefined;
  const message =
    code === '002003'
      ? 'The demo tables are missing. Run the SQL in sql/ first.'
      : code === '003001'
        ? 'This role cannot read the demo tables.'
        : 'Snowflake did not answer. Check the server log.';
  return Response.json({ error: message, code }, { status: 500 });
}
