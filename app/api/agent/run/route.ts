/**
 * POST /api/agent/run ({ industry }) → "Watch it run live": opens a run and streams TEAL_AGENT working it
 * through the Cortex Agents REST API. The agent calls the seven tools itself and stops at Awaiting approval.
 */
import { pumpAgentStream, sseResponse } from '@/lib/agent-stream';
import { AGENT, finishRun, refreshBundlesNow, runAgent, startAgentRun } from '@/lib/data';
import { isIndustry } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 480;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { industry?: unknown };
  if (!isIndustry(body.industry)) return Response.json({ error: 'Unknown business' }, { status: 400 });
  const industry = body.industry;

  return sseResponse(async (emit) => {
    const { runId, brand } = await startAgentRun(industry);
    emit({ type: 'run', runId });
    const res = await runAgent(
      AGENT.ops,
      `Live run for ${brand}, started by a manager from the app. run_id: ${runId}. ` +
        'Check the weather risk signals for today and, if the playbook applies, prepare the campaign for approval.',
      req.signal,
    );
    const text = await pumpAgentStream(res.body!, emit);
    await finishRun(runId, text);
    // The decision cards and brief quote the new proposal.
    await refreshBundlesNow();
  });
}
