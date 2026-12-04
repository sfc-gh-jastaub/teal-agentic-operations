/** POST /api/runs/:runId/redraft ({ level }) → a fresh Cortex draft for that level's cohort member (not stored). */
import { RUN_ID } from '@/lib/agent-stream';
import { errorResponse, redraftLive } from '@/lib/data';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  const body = (await req.json().catch(() => ({}))) as { level?: unknown };
  if (!RUN_ID.test(runId) || !['L1', 'L2', 'L3'].includes(String(body.level))) {
    return Response.json({ error: 'Unknown message' }, { status: 400 });
  }
  try {
    return Response.json(await redraftLive(runId, String(body.level)));
  } catch (e) {
    return errorResponse('redraft', e);
  }
}
