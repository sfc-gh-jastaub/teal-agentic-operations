/**
 * POST /api/runs ({ industry, lever, segments }) → Investigate page 2: opens a manager run and builds
 * its cohort and action plan with the same tools Teal Agent uses (BUILD_COHORT, ASSIGN_ACTIONS).
 */
import { parseSegments } from '@/lib/compute';
import { errorResponse, loadRun, startManagerRun } from '@/lib/data';
import { isIndustry } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { industry?: unknown; lever?: unknown; segments?: unknown };
  const lever = Number(body.lever);
  if (!isIndustry(body.industry) || !Number.isInteger(lever) || lever < 1 || lever > 30) {
    return Response.json({ error: 'Pick a business and lever value first' }, { status: 400 });
  }
  const segments = parseSegments(Array.isArray(body.segments) ? body.segments.join(',') : String(body.segments ?? ''));
  try {
    const runId = await startManagerRun(body.industry, lever, segments);
    return Response.json(await loadRun(runId));
  } catch (e) {
    return errorResponse('run', e);
  }
}
