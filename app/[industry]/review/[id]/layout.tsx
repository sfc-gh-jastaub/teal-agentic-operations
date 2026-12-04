/**
 * Agent Review opens a campaign the agent prepared: each business's flood campaign. Listing them lets the
 * static sample export those pages; the live app still renders any other id on demand.
 */
const FLOOD_CAMPAIGN: Record<string, string> = { insurance: 'INS-FLOOD', automotive: 'AUT-FLOOD', energy: 'ENE-FLOOD' };

export function generateStaticParams({ params }: { params: { industry: string } }) {
  return FLOOD_CAMPAIGN[params.industry] ? [{ id: FLOOD_CAMPAIGN[params.industry] }] : [];
}

export default function ReviewLayout({ children }: { children: React.ReactNode }) {
  return children;
}
