/** GET /api/bundle/:industry: everything one business needs for the demo, in one query. */
import { errorResponse, loadBundle } from '@/lib/data';
import { isIndustry } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ industry: string }> }) {
  const { industry } = await params;
  if (!isIndustry(industry)) return Response.json({ error: 'Unknown business' }, { status: 404 });
  try {
    const bundle = await loadBundle(industry);
    if (!bundle) return Response.json({ error: 'No data for this business' }, { status: 404 });
    return Response.json(bundle);
  } catch (e) {
    return errorResponse('bundle', e);
  }
}
