/** GET /api/runs/:runId → the run with its steps, action ladder and drafted messages. */
import { RUN_ID } from '@/lib/agent-stream';
import { errorResponse, loadRun } from '@/lib/data';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  if (!RUN_ID.test(runId)) return Response.json({ error: 'Unknown run' }, { status: 404 });
  try {
    const run = await loadRun(runId);
    return run ? Response.json(run) : Response.json({ error: 'Unknown run' }, { status: 404 });
  } catch (e) {
    return errorResponse('run', e);
  }
}
