/**
 * POST /api/ask ({ industry, question }) → streams TEAL_ADVISOR: a read-only Cortex Agent that answers with
 * Cortex Analyst over the business's semantic view. Events: status, tool, result (with the SQL), text, final.
 */
import { pumpAgentStream, sseResponse } from '@/lib/agent-stream';
import { AGENT, runAgent } from '@/lib/data';
import { isIndustry } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { industry?: unknown; question?: unknown };
  const question = typeof body.question === 'string' ? body.question.trim().slice(0, 400) : '';
  if (!isIndustry(body.industry) || question.length < 3) {
    return Response.json({ error: 'Ask a question first' }, { status: 400 });
  }
  const industry = body.industry;
  return sseResponse(async (emit) => {
    const res = await runAgent(AGENT.advisor, `[Business: ${industry}] ${question}`, req.signal);
    await pumpAgentStream(res.body!, emit);
  });
}
