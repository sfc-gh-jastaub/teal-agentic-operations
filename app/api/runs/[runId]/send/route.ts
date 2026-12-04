/** POST /api/runs/:runId/send ({ approver }) → SEND_CAMPAIGN. The only way anything is sent: a person approving. */
import { RUN_ID } from '@/lib/agent-stream';
import { errorResponse, sendRun } from '@/lib/data';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  if (!RUN_ID.test(runId)) return Response.json({ error: 'Unknown run' }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { approver?: unknown };
  const approver = typeof body.approver === 'string' ? body.approver.slice(0, 80) : 'Area manager';
  try {
    return Response.json(await sendRun(runId, approver));
  } catch (e) {
    return errorResponse('send', e);
  }
}
