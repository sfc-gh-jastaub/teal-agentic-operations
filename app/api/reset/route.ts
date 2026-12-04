/** POST /api/reset ({ industry }): put the Hub back to its starting state for the next run. */
import { errorResponse, resetDemo } from '@/lib/data';
import { isIndustry } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { industry?: unknown };
  const target = body.industry === 'all' ? 'all' : isIndustry(body.industry) ? body.industry : null;
  if (!target) return Response.json({ error: 'Unknown business' }, { status: 400 });
  try {
    await resetDemo(target);
    return Response.json({ reset: target });
  } catch (e) {
    return errorResponse('reset', e);
  }
}
