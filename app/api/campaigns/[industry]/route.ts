/** GET /api/campaigns/:industry → every campaign for the Hub. Sending goes through /api/runs/:runId/send. */
import { errorResponse, loadCampaigns } from '@/lib/data';
import { isIndustry } from '@/lib/types';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ industry: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { industry } = await params;
  if (!isIndustry(industry)) return Response.json({ error: 'Unknown business' }, { status: 404 });
  try {
    return Response.json(await loadCampaigns(industry));
  } catch (e) {
    return errorResponse('campaigns', e);
  }
}
