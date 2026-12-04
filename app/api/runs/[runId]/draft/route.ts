/** POST /api/runs/:runId/draft → DRAFT_MESSAGES: Cortex writes one example per action level for real cohort members. */
import { RUN_ID } from '@/lib/agent-stream';
import { draftRunMessages, errorResponse, loadRun } from '@/lib/data';

export const dynamic = 'force-dynamic';

export async function POST(_req: Request, { params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  if (!RUN_ID.test(runId)) return Response.json({ error: 'Unknown run' }, { status: 404 });
  try {
    await draftRunMessages(runId);
    return Response.json(await loadRun(runId));
  } catch (e) {
    return errorResponse('draft', e);
  }
}
