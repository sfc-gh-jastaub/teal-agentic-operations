'use client';

/** Under the hood: how the data flows through Snowflake to the decisions on these screens. */
import { DataFlow, FlowLegend } from '@/components/data-flow';
import { PageError, PageLoading } from '@/components/page-state';
import { BannerBadge, PageBanner } from '@/components/shell/banner';
import { useBundle, useCampaigns } from '@/lib/hooks';
import type { IndustryId } from '@/lib/types';
import { useParams } from 'next/navigation';

export default function UnderTheHoodPage() {
  const { industry } = useParams<{ industry: IndustryId }>();
  const { data: bundle, error, refetch } = useBundle(industry);
  const { data: campaigns } = useCampaigns(industry);

  if (error) return <PageError message={error.message} onRetry={() => refetch()} />;
  if (!bundle) return <PageLoading />;

  return (
    <div className="flex flex-col gap-5">
      <PageBanner
        industry={industry}
        brand={bundle.persona.brand}
        title="Under the hood"
        subtitle="How data moves through Snowflake to the decisions on these screens"
        badge={<BannerBadge tone="ai">Snowflake</BannerBadge>}
      />

      <section className="card-surface p-6 animate-rise" style={{ animationDelay: '80ms' }} id="data-flow">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-[19px] font-semibold">Data flow</h2>
            <p className="text-[13.5px] text-muted-foreground">
              Every box is a real object in <span className="font-mono text-[12.5px]">TEAL_OPS</span>, with this morning&apos;s figures for{' '}
              {bundle.persona.brand}.
            </p>
          </div>
          <FlowLegend />
        </div>
        <DataFlow industry={industry} bundle={bundle} campaigns={campaigns ?? []} />
      </section>
    </div>
  );
}
