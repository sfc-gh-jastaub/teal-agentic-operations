// Records what the static sample (docs/try/) replays, from the live app connected to Snowflake.
//
//   npm run dev -- --port 3210          (in another terminal, with .env.local set)
//   APP_URL=http://localhost:3210 node scripts/capture-sample.mjs [insurance automotive energy]
//
// Per business: one live Teal Agent run (~80 s, recorded event by event with its timing), a reset so the
// Hub shows that proposal, the manager's haze run with its Cortex drafts, one redraft per level, and the
// three suggested Ask questions. Then the bundles, campaigns and personas as the app reads them.
// Writes public/sample/. About 3 minutes per business. Leaves every business reset.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const APP = (process.env.APP_URL ?? 'http://localhost:3210').replace(/\/$/, '');
const OUT = 'public/sample';
const ALL = ['insurance', 'automotive', 'energy'];
const picked = process.argv.slice(2).filter((a) => ALL.includes(a));
const INDUSTRIES = picked.length ? picked : ALL;
const SUGGESTIONS = JSON.parse(readFileSync('lib/ask-suggestions.json', 'utf8'));

mkdirSync(OUT, { recursive: true });
const t0 = Date.now();
const log = (msg) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s] ${msg}`);
const save = (name, value) => writeFileSync(join(OUT, name), JSON.stringify(value));

async function get(path) {
  const r = await fetch(APP + path);
  if (!r.ok) throw new Error(`GET ${path} → ${r.status} ${await r.text()}`);
  return r.json();
}

async function post(path, body) {
  const r = await fetch(APP + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`POST ${path} → ${r.status} ${await r.text()}`);
  return r.json();
}

/** POST to one of our SSE routes and keep every event with the ms it arrived at. */
async function record(path, body) {
  const start = Date.now();
  const r = await fetch(APP + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok || !r.body) throw new Error(`POST ${path} → ${r.status} ${await r.text()}`);
  const events = [];
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let cut;
    while ((cut = buffer.indexOf('\n\n')) >= 0) {
      const line = buffer.slice(0, cut).trim();
      buffer = buffer.slice(cut + 2);
      if (line.startsWith('data:')) events.push({ t: Date.now() - start, e: JSON.parse(line.slice(5)) });
    }
  }
  const failed = events.find((x) => x.e.type === 'error');
  if (failed) throw new Error(`${path} stopped: ${failed.e.message}`);
  return { seconds: Math.round((Date.now() - start) / 100) / 10, events };
}

for (const industry of INDUSTRIES) {
  log(`${industry}: live Teal Agent run`);
  const agent = await record('/api/agent/run', { industry });
  const runId = agent.events.find((x) => x.e.type === 'run')?.e.runId;
  if (!runId) throw new Error(`${industry}: the agent run did not report a run id`);
  save(`agent-run-${industry}.json`, { runId, ...agent });
  log(`${industry}: ${runId} finished in ${agent.seconds}s (${agent.events.length} events)`);

  // Reset restores the latest real proposal, which is the run we just recorded.
  await post('/api/reset', { industry });

  const bundle = await get(`/api/bundle/${industry}`);
  const haze = bundle.scenarios.find((s) => s.mode === 'investigate');
  log(`${industry}: manager run, ${haze.scenarioId} lever ${haze.demoLever}, high segment`);
  const opened = await post('/api/runs', { industry, lever: haze.demoLever, segments: ['high'] });
  const manager = await post(`/api/runs/${opened.run.runId}/draft`, {});
  save(`manager-run-${industry}.json`, manager);

  const redrafts = {};
  for (const id of [manager.run.runId, runId]) {
    const run = id === runId ? await get(`/api/runs/${id}`) : manager;
    redrafts[id] = {};
    for (const m of run.messages ?? []) {
      log(`${industry}: redraft ${id} ${m.level}`);
      redrafts[id][m.level] = await post(`/api/runs/${id}/redraft`, { level: m.level });
    }
  }
  save(`redrafts-${industry}.json`, redrafts);

  const answers = [];
  for (const question of SUGGESTIONS[industry]) {
    log(`${industry}: ask "${question}"`);
    answers.push({ question, ...(await record('/api/ask', { industry, question })) });
  }
  save(`ask-${industry}.json`, answers);
}

// What every screen reads, with each business back at the start of the story.
for (const industry of ALL) {
  await post('/api/reset', { industry });
  const campaigns = await get(`/api/campaigns/${industry}`);
  save(`bundle-${industry}.json`, await get(`/api/bundle/${industry}`));
  save(`campaigns-${industry}.json`, campaigns);
  for (const c of campaigns.filter((x) => x.runId)) save(`run-${c.runId}.json`, await get(`/api/runs/${c.runId}`));
}
save('personas.json', await get('/api/personas'));

const now = new Date();
save('meta.json', {
  capturedAt: now.toISOString(),
  // The day the sample is frozen on, in Singapore: the app shows this date instead of today.
  demoDate: now.toLocaleDateString('en-CA', { timeZone: 'Asia/Singapore' }),
});
log(`done → ${OUT}/`);
