/** POST /api/campaigns/:industry/:id/approve → the manager approves the agent's campaign: SEND_CAMPAIGN on its run. */
import { errorResponse, runOfCampaign, sendRun } from '@/lib/data';
import { isIndustry } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ industry: string; id: string }> }) {
  const { industry, id } = await params;
  if (!isIndustry(industry) || !/^[A-Z0-9-]{3,40}$/.test(id)) {
    return Response.json({ error: 'Unknown campaign' }, { status: 404 });
  }
  const body = (await req.json().catch(() => ({}))) as { approver?: unknown };
  const approver = typeof body.approver === 'string' ? body.approver.slice(0, 80) : 'Area manager';
  try {
    const runId = await runOfCampaign(industry, id);
    if (!runId) return Response.json({ error: 'That campaign has no prepared run. Reset the demo.' }, { status: 409 });
    return Response.json(await sendRun(runId, approver));
  } catch (e) {
    return errorResponse('approve', e);
  }
}
