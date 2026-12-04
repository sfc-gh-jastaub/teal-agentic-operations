'use client';

import { CountUp } from '@/components/count-up';
import { PageError, PageLoading } from '@/components/page-state';
import { BannerBadge, PageBanner } from '@/components/shell/banner';
import { useToast } from '@/components/toast';
import { Pill } from '@/components/ui-bits';
import { useBundle, useCampaigns } from '@/lib/hooks';
import { count, dayMonth, money } from '@/lib/money';
import type { Bundle, Campaign, IndustryId } from '@/lib/types';
import { cn } from '@/lib/utils';
import { ArrowRight, Bot, CheckCircle2, Clock, Quote, Radio, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';

export default function HubPage() {
  const { industry } = useParams<{ industry: IndustryId }>();
  const { data: bundle, error, refetch } = useBundle(industry);
  const { data: campaigns, error: cError } = useCampaigns(industry);
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const tab = search.get('tab') === 'past' ? 'past' : 'active';
  const highlight = search.get('launched') ?? search.get('approved');
  const toasted = useRef<string | null>(null);

  // One toast per launch or approval, once the fresh row has arrived.
  useEffect(() => {
    if (!highlight || !campaigns || toasted.current === highlight) return;
    const c = campaigns.find((x) => x.campaignId === highlight);
    if (!c || c.status !== 'LIVE') return;
    toasted.current = highlight;
    toast({
      title: `${c.name} is live`,
      detail:
        c.origin === 'Teal Agent'
          ? `Approved. The agent is sending to ${count(c.reached)} ${c.reachedNoun} now.`
          : `${count(c.reached)} personalised messages are on their way.`,
    });
  }, [highlight, campaigns, toast]);

  if (error || cError) return <PageError message={(error ?? cError)!.message} onRetry={() => refetch()} />;
  if (!bundle || !campaigns) return <PageLoading />;

  const live = campaigns.filter((c) => c.status === 'LIVE');
  const awaiting = campaigns.filter((c) => c.status === 'AWAITING_APPROVAL');
  const past = campaigns.filter((c) => c.status === 'COMPLETED');
  const reached = live.reduce((a, c) => a + c.reached, 0);
  const protectedValue = live.reduce((a, c) => a + c.expectedValue, 0);
  const todays = live.filter((c) => c.scenarioId);
  const setTab = (t: 'active' | 'past') => router.replace(t === 'past' ? `${pathname}?tab=past` : pathname, { scroll: false });

  return (
    <div className="flex flex-col gap-5">
      <PageBanner
        industry={industry}
        brand={bundle.persona.brand}
        title="Agentic Campaign Hub"
        subtitle="Every campaign that is running, and the value it is protecting"
        badge={<BannerBadge tone="ai">Measure</BannerBadge>}
      />

      <div className="grid grid-cols-4 gap-4">
        <HubKpi label="Live campaigns" value={live.length} format={(n) => String(Math.round(n))} icon={Radio} />
        <HubKpi label="Reached" value={reached} format={count} sub="people and sites in live campaigns" />
        <HubKpi label="Value protected" value={protectedValue} format={money} sub="expected, live campaigns" tone="good" />
        <HubKpi label="Awaiting approval" value={awaiting.length} format={(n) => String(Math.round(n))} sub={awaiting.length ? 'prepared by Teal Agent' : 'nothing waiting'} tone={awaiting.length ? 'ai' : undefined} />
      </div>

      <div className="flex items-center gap-6 border-b">
        {(['active', 'past'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={cn(
              '-mb-px border-b-2 px-1 pb-2.5 text-[15px] font-semibold transition',
              tab === t ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {t === 'active' ? `Active · ${live.length + awaiting.length}` : `Past · ${past.length}`}
          </button>
        ))}
      </div>

      {tab === 'active' ? (
        <div className="flex flex-col gap-5">
          {awaiting.map((c) => (
            <AwaitingCard key={c.campaignId} industry={industry} campaign={c} bundle={bundle} />
          ))}
          {awaiting.length === 0 && todays.length >= 2 && <DoneToday bundle={bundle} todays={todays} />}
          <section className="card-surface overflow-hidden">
            <div className="grid grid-cols-[2.2fr_1.4fr_0.8fr_0.8fr_1.5fr] gap-5 border-b bg-muted px-6 py-2.5 text-[11.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
              <span>Live campaign</span>
              <span>Cohort</span>
              <span className="text-right">Reached</span>
              <span className="text-right">Engagement</span>
              <span>Value protected</span>
            </div>
            {live.length === 0 && <div className="px-6 py-8 text-center text-[14px] text-muted-foreground">No live campaigns.</div>}
            {live.map((c, i) => (
              <LiveRow key={c.campaignId} c={c} fresh={c.campaignId === highlight} delay={i * 70} />
            ))}
          </section>
        </div>
      ) : (
        <PastTable past={past} />
      )}
    </div>
  );
}

function HubKpi({
  label,
  value,
  format,
  sub,
  tone,
  icon: Icon,
}: {
  label: string;
  value: number;
  format: (n: number) => string;
  sub?: string;
  tone?: 'good' | 'ai';
  icon?: typeof Radio;
}) {
  return (
    <div className="card-surface p-5 animate-rise">
      <div className="flex items-center gap-2 text-[13px] font-medium text-muted-foreground">
        {Icon && <Icon className="h-3.5 w-3.5 text-primary" />} {label}
      </div>
      <div className={cn('mt-2 font-display text-[34px] font-semibold leading-none tnum', tone === 'good' && 'text-success', tone === 'ai' && 'text-ai')}>
        <CountUp value={value} format={format} duration={1100} />
      </div>
      {sub && <div className="mt-2 text-[12.5px] text-muted-foreground">{sub}</div>}
    </div>
  );
}

function AwaitingCard({ industry, campaign, bundle }: { industry: IndustryId; campaign: Campaign; bundle: Bundle }) {
  const scenario = bundle.scenarios.find((s) => s.scenarioId === campaign.scenarioId);
  return (
    <Link
      href={`/${industry}/review/${campaign.campaignId}`}
      className="group relative flex items-center gap-6 overflow-hidden rounded-2xl border-2 border-ai/40 bg-gradient-to-r from-card via-card to-ai-soft p-6 shadow-lift transition hover:-translate-y-0.5 animate-rise"
    >
      <span className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-[#29b5e8] to-[#14b8a6]" />
      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#29b5e8] to-[#0b6fa4] text-white shadow-card animate-glow">
        <Bot className="h-7 w-7" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone="ai">Awaiting your approval</Pill>
          <span className="flex items-center gap-1 font-mono text-[12.5px] text-muted-foreground">
            <Clock className="h-3.5 w-3.5" /> Prepared by Teal Agent at {campaign.preparedTime}
          </span>
        </div>
        <div className="mt-2 font-display text-[22px] font-semibold leading-tight">{campaign.name}</div>
        <div className="mt-1 text-[14px] text-muted-foreground">
          {campaign.triggerText} · {campaign.cohortText}
        </div>
        {scenario && <div className="mt-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-foreground/70">{scenario.ruleLine}</div>}
      </div>
      <div className="shrink-0 text-right">
        <div className="text-[12px] font-medium text-muted-foreground">Expected net value</div>
        <div className="font-display text-[34px] font-bold leading-none tnum text-success">{money(campaign.expectedValue)}</div>
        <div className="mt-1 text-[12.5px] text-muted-foreground">{campaign.expectedImpact}</div>
      </div>
      <span className="ml-2 flex shrink-0 items-center gap-2 rounded-xl bg-ai px-5 py-3 text-[15px] font-semibold text-white transition group-hover:brightness-110 dark:text-[#03161a]">
        Review <ArrowRight className="h-4 w-4" />
      </span>
    </Link>
  );
}

function LiveRow({ c, fresh, delay }: { c: Campaign; fresh: boolean; delay: number }) {
  const today = !c.valueToDate;
  const pct = c.expectedValue ? Math.min(100, ((c.valueToDate ?? 0) / c.expectedValue) * 100) : 0;
  return (
    <div
      className={cn(
        'grid grid-cols-[2.2fr_1.4fr_0.8fr_0.8fr_1.5fr] items-center gap-5 border-b px-6 py-4 last:border-b-0 animate-rise',
        fresh && 'bg-accent/50',
      )}
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate text-[15px] font-semibold">{c.name}</span>
          {today && <Pill tone="good">Launched today</Pill>}
        </div>
        <div className="mt-1 flex items-center gap-2 text-[12.5px] text-muted-foreground">
          <OriginChip origin={c.origin} />
          <span className="truncate">{c.triggerText}</span>
        </div>
      </div>
      <div className="text-[13.5px] text-foreground/85">{c.cohortText}</div>
      <div className="text-right font-display text-[17px] font-semibold tnum">{count(c.reached)}</div>
      <div className="text-right text-[14px] tnum">
        {c.engagementPct != null ? (
          `${c.engagementPct}%`
        ) : (
          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-primary">
            <span className="h-2 w-2 animate-pulse rounded-full bg-primary" /> Sending
          </span>
        )}
      </div>
      <div>
        <div className="flex items-baseline justify-between text-[13px]">
          <span className="font-semibold tnum">{money(c.valueToDate ?? 0)}</span>
          <span className="text-muted-foreground tnum">of {money(c.expectedValue)}</span>
        </div>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-secondary">
          <div className="h-full rounded-full bg-success animate-grow-x" style={{ width: `${Math.max(pct, 2)}%` }} />
        </div>
        <div className="mt-1 text-[12px] text-muted-foreground">{c.expectedImpact} expected · since {dayMonth(c.startedOn)}</div>
      </div>
    </div>
  );
}

function OriginChip({ origin }: { origin: Campaign['origin'] }) {
  return origin === 'Teal Agent' ? (
    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-ai-soft px-1.5 py-0.5 text-[11.5px] font-semibold text-ai">
      <Bot className="h-3 w-3" /> Teal Agent
    </span>
  ) : (
    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-secondary px-1.5 py-0.5 text-[11.5px] font-semibold text-foreground/75">
      <UserRound className="h-3 w-3" /> Manager
    </span>
  );
}

/** The closing frame: both of today's decisions are live. */
function DoneToday({ bundle, todays }: { bundle: Bundle; todays: Campaign[] }) {
  const total = todays.reduce((a, c) => a + c.expectedValue, 0);
  const mine = todays.find((c) => c.origin === 'Manager');
  const agent = todays.find((c) => c.origin === 'Teal Agent');
  return (
    <section className="banner-ink relative overflow-hidden rounded-2xl p-7 shadow-lift animate-rise">
      <div className="flex items-center gap-8">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.14em] text-[#99f6e4]">
            <CheckCircle2 className="h-4 w-4" /> Both of today&apos;s decisions are live
          </div>
          <div className="mt-3 flex items-start gap-3">
            <Quote className="mt-1 h-6 w-6 shrink-0 text-brand" />
            <p className="font-display text-[26px] font-semibold leading-snug text-white">
              Investigate when it needs judgement. Approve when the agent has done the work.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-3 text-[13.5px] text-ink-muted">
            {mine && (
              <span className="flex items-center gap-1.5 rounded-lg bg-white/[0.07] px-3 py-1.5">
                <UserRound className="h-4 w-4" /> {bundle.persona.firstName} investigated: {mine.name} · {money(mine.expectedValue)}
              </span>
            )}
            {agent && (
              <span className="flex items-center gap-1.5 rounded-lg bg-white/[0.07] px-3 py-1.5">
                <Bot className="h-4 w-4" /> Agent prepared, {bundle.persona.firstName} approved: {agent.name} · {money(agent.expectedValue)}
              </span>
            )}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-[12.5px] text-ink-muted">Protected this morning</div>
          <div className="font-display text-[56px] font-bold leading-none tnum text-[#5eead4]">
            <CountUp value={total} format={money} duration={1300} />
          </div>
          <div className="mt-1 text-[12.5px] text-ink-muted">expected net value, before 08:00</div>
        </div>
      </div>
    </section>
  );
}

function PastTable({ past }: { past: Campaign[] }) {
  const max = Math.max(1, ...past.flatMap((c) => [c.expectedValue, c.actualValue ?? 0]));
  return (
    <section className="card-surface overflow-hidden animate-rise">
      <div className="grid grid-cols-[2fr_1.2fr_0.7fr_2fr_1fr] gap-5 border-b bg-muted px-6 py-2.5 text-[11.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
        <span>Campaign</span>
        <span>Ran</span>
        <span className="text-right">Reached</span>
        <span>Expected vs actual value</span>
        <span>Outcome</span>
      </div>
      {past.map((c) => {
        const beat = (c.actualValue ?? 0) >= c.expectedValue;
        return (
          <div key={c.campaignId} className="grid grid-cols-[2fr_1.2fr_0.7fr_2fr_1fr] items-center gap-5 border-b px-6 py-4 last:border-b-0">
            <div className="min-w-0">
              <div className="truncate text-[15px] font-semibold">{c.name}</div>
              <div className="mt-1 flex items-center gap-2 text-[12.5px] text-muted-foreground">
                <OriginChip origin={c.origin} />
                <span className="truncate">{c.triggerText}</span>
              </div>
            </div>
            <div className="text-[13.5px] text-foreground/85">
              {dayMonth(c.startedOn)} – {dayMonth(c.endedOn)}
            </div>
            <div className="text-right font-display text-[16px] font-semibold tnum">{count(c.reached)}</div>
            <div className="space-y-1.5">
              <Bar label="Expected" value={c.expectedValue} max={max} className="bg-[var(--chart-axis)]/50" note={c.expectedImpact} />
              <Bar label="Actual" value={c.actualValue ?? 0} max={max} className={beat ? 'bg-success' : 'bg-[#f59e0b]'} note={c.actualImpact} />
            </div>
            <div>
              <Pill tone={beat ? 'good' : 'risk'}>{c.outcome}</Pill>
            </div>
          </div>
        );
      })}
    </section>
  );
}

function Bar({ label, value, max, className, note }: { label: string; value: number; max: number; className: string; note?: string }) {
  return (
    <div className="grid grid-cols-[62px_1fr_64px] items-center gap-2 text-[12px]">
      <span className="text-muted-foreground">{label}</span>
      <span className="h-2 overflow-hidden rounded-full bg-secondary" title={note}>
        <span className={cn('block h-full rounded-full animate-grow-x', className)} style={{ width: `${(value / max) * 100}%` }} />
      </span>
      <span className="text-right font-semibold tnum">{money(value)}</span>
    </div>
  );
}
