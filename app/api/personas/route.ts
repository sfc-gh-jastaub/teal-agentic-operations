/** GET /api/personas: the three businesses for the landing page, with what is waiting today. */
import { errorResponse, loadPersonaCards } from '@/lib/data';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return Response.json(await loadPersonaCards());
  } catch (e) {
    return errorResponse('personas', e);
  }
}
