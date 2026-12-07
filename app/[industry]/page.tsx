'use client';

import { BriefModal } from '@/components/brief-modal';
import { PsiChart, Sparkline, TrendChart } from '@/components/charts';
import { PageLoading, PageError } from '@/components/page-state';
import { SingaporeMap } from '@/components/sg-map';
import { BannerBadge, PageBanner } from '@/components/shell/banner';
import { ModelChip, Pill } from '@/components/ui-bits';
import { useBundle, useCampaigns } from '@/lib/hooks';
import { briefPoints, leverValues, optionsAt } from '@/lib/compute';
import { count, demoDateLong, money } from '@/lib/money';
import { SAMPLE } from '@/lib/sample';
import type { Bundle, Campaign, IndustryId, Kpi } from '@/lib/types';
import { cn } from '@/lib/utils';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Bot, CheckCircle2, ChevronRight, CloudRain, Database, Search, Sparkles, Wind } from 'lucide-react';
import Link from 'next/link';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';

export default function DashboardPage() {
  const { industry } = useParams<{ industry: IndustryId }>();
  const { data: bundle, error, refetch } = useBundle(industry);
  const { data: campaigns } = useCampaigns(industry);
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const briefOpen = search.get('brief') === '1';
  const setBrief = (v: boolean) => router.replace(v ? `${pathname}?brief=1` : pathname, { scroll: false });

  if (error) return <PageError message={error.message} onRetry={() => refetch()} />;
  if (!bundle) return <PageLoading />;

  const agentCampaign = campaigns?.find((c) => c.scenarioId === 'flood' && c.origin === 'Teal Agent');
  const managerCampaign = campaigns?.find((c) => c.scenarioId === 'haze' && c.origin === 'Manager');

  return (
    <div className="flex flex-col gap-5">
      <PageBanner
        industry={industry}
        brand={bundle.persona.brand}
        title="Operations Dashboard"
        subtitle={`${bundle.persona.personaTitle} · Singapore · ${demoDateLong()}`}
        badge={<BannerBadge>{SAMPLE ? 'Sample' : 'Live'}</BannerBadge>}
      />

      <PersonaCard bundle={bundle} />

      <BriefStrip bundle={bundle} onOpen={() => setBrief(true)} agentCampaign={agentCampaign} managerCampaign={managerCampaign} />

      <div className="grid grid-cols-4 gap-4">
        {bundle.kpis.map((k, i) => (
          <KpiTile key={k.kpiId} kpi={k} delay={120 + i * 70} />
        ))}
      </div>
      <div className="-mt-2 flex items-center justify-end gap-1.5 text-[12px] text-muted-foreground">
        <Database className="h-3.5 w-3.5 text-ai" />
        KPIs computed through the semantic view <span className="font-mono">{bundle.stack.semanticView.split('.').at(-1)}</span>
        <span className="opacity-60">· the same definitions Ask uses</span>
      </div>

      <div className="grid grid-cols-12 gap-5">
        <RiskWatch bundle={bundle} className="col-span-8" />
        <Decisions industry={industry} bundle={bundle} agentCampaign={agentCampaign} managerCampaign={managerCampaign} className="col-span-4" />
        <section className="card-surface col-span-8 p-6 animate-rise" style={{ animationDelay: '360ms' }}>
          <div className="mb-3 flex items-start justify-between">
            <div>
              <h2 className="font-display text-[19px] font-semibold">{bundle.persona.trendTitle}</h2>
              <p className="text-[13.5px] text-muted-foreground">{bundle.persona.trendSub} · last two weeks shaded</p>
            </div>
            <div className="flex items-center gap-4 text-[12.5px] text-muted-foreground">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-chart-1" />{bundle.persona.trendActualLabel}</span>
              <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 border-t-2 border-dashed border-chart-2" />Budget</span>
            </div>
          </div>
          <div className="h-[250px]">
            <TrendChart data={bundle.trend} actualLabel={bundle.persona.trendActualLabel} />
          </div>
        </section>
        <Overnight bundle={bundle} className="col-span-4" />
      </div>

      <BriefModal open={briefOpen} onOpenChange={setBrief} industry={industry} bundle={bundle} agentCampaign={agentCampaign} />
    </div>
  );
}

function PersonaCard({ bundle }: { bundle: Bundle }) {
  const p = bundle.persona;
  // Population of each scenario's model-scored book (same count at every lever value).
  const book = (mode: 'investigate' | 'agentic') => {
    const s = bundle.scenarios.find((x) => x.mode === mode);
    if (!s) return 0;
    const v = leverValues(bundle.levers, s.scenarioId)[0];
    return optionsAt(bundle.levers, s.scenarioId, v).reduce((a, o) => a + o.units, 0);
  };
  const haze = book('investigate');
  const flood = book('agentic');
  const lead = p.scopeLine.match(/^[\d,]+/)?.[0];
  const kpi = (id: number) => bundle.kpis[id];

  const { text, chips } =
    p.industry === 'insurance'
      ? {
          text: `${p.firstName} runs ${p.brand} in Singapore. She looks after ${lead ?? count(haze + flood)} policyholders and the cost of their claims, so anything that sends customers to hospital or into a flooded road lands on her numbers.`,
          chips: [`${lead} policyholders`, `${count(haze)} health · ${count(flood)} motor`, kpi(0) && `${kpi(0).valueText} premium, year to date`],
        }
      : p.industry === 'automotive'
        ? {
            text: `${p.firstName} runs ${p.brand}' ${p.scopeLine.split(', ').slice(0, 2).join(' and ')}. He looks after ${count(flood)} vehicles on the lots and the service bays, so haze that clogs cabin filters or a flash flood near a yard lands on his numbers.`,
            chips: [p.scopeLine.split(', ').slice(0, 2).join(' · '), `${count(flood)} vehicles on the lots`, `${count(haze)} service customers`],
          }
        : {
            text: `${p.firstName} runs ${p.brand}'s ${count(haze)} petrol stations and their convenience stores. She keeps pumps flowing and shelves full, so haze that empties the mask shelves or a flood that delays a tanker drop lands on her numbers.`,
            chips: [`${count(haze)} stations`, kpi(0) && `${kpi(0).valueText} fuel`, `${count(flood)} tanker drops today`],
          };

  return (
    <section className="card-surface flex items-center gap-5 px-6 py-4 animate-rise" style={{ animationDelay: '40ms' }} aria-label={`About ${p.personaName}`}>
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-accent font-display text-[15px] font-semibold text-primary">
        {p.initials}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <h2 className="font-display text-[16px] font-semibold">Meet {p.personaName}</h2>
          <span className="text-[13px] text-muted-foreground">
            {p.personaTitle} · Teal Enterprises, {p.business}
          </span>
        </div>
        <p className="mt-1 max-w-[860px] text-[13.5px] leading-relaxed text-foreground/85">{text}</p>
      </div>
      <div className="flex shrink-0 flex-col items-stretch gap-1.5">
        {chips.filter(Boolean).map((c) => (
          <span key={String(c)} className="rounded-full bg-secondary px-3 py-1 text-center text-[12px] font-semibold tnum text-foreground/80">
            {c}
          </span>
        ))}
      </div>
    </section>
  );
}

function BriefStrip({
  bundle,
  onOpen,
  agentCampaign,
  managerCampaign,
}: {
  bundle: Bundle;
  onOpen: () => void;
  agentCampaign?: Campaign;
  managerCampaign?: Campaign;
}) {
  const s1 = bundle.scenarios.find((s) => s.mode === 'investigate')!;
  const s2 = bundle.scenarios.find((s) => s.mode === 'agentic')!;
  const open = [!managerCampaign && s1.shortTitle, agentCampaign?.status === 'AWAITING_APPROVAL' && s2.shortTitle].filter(Boolean);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="glass-light group flex w-full items-center gap-4 rounded-2xl px-5 py-4 text-left shadow-card transition hover:shadow-lift animate-rise"
      style={{ animationDelay: '80ms' }}
    >
      <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#29b5e8] to-[#0b6fa4] text-white">
        <Sparkles className="h-5 w-5" />
        {open.length > 0 && (
          <span className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-critical text-[11px] font-bold text-white ring-2 ring-card">
            {open.length}
          </span>
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[15px] font-semibold">
          Morning brief
          <span className="font-normal text-muted-foreground">
            {' · '}
            {open.length
              ? `${open.length} decision${open.length > 1 ? 's' : ''} need${open.length > 1 ? '' : 's'} you: ${open.join(', ').toLowerCase()}`
              : 'all decisions made today'}
          </span>
        </div>
        <div className="mt-0.5 truncate text-[13px] text-muted-foreground">{briefPoints(bundle.brief?.narrative).join(' · ')}</div>
      </div>
      <span className="flex shrink-0 items-center gap-1.5 rounded-lg bg-ink px-4 py-2 text-[13.5px] font-semibold text-white transition group-hover:bg-ink-3">
        Open brief <ChevronRight className="h-4 w-4" />
      </span>
    </button>
  );
}

function KpiTile({ kpi, delay }: { kpi: Kpi; delay: number }) {
  const Arrow = kpi.deltaDir === 'down' ? ArrowDownRight : ArrowUpRight;
  const tone = kpi.deltaTone === 'good' ? 'text-success' : kpi.deltaTone === 'bad' ? 'text-critical' : 'text-muted-foreground';
  return (
    <div className="card-surface min-w-0 p-5 animate-rise" style={{ animationDelay: `${delay}ms` }}>
      <div className="truncate text-[13px] font-medium text-muted-foreground">{kpi.label}</div>
      <div className="mt-2 flex items-end justify-between gap-2">
        <div
          className={cn(
            'whitespace-nowrap font-display font-semibold leading-none tnum',
            kpi.valueText.length > 8 ? 'text-[26px]' : 'text-[32px]',
          )}
        >
          {kpi.valueText}
        </div>
        <div className="flex min-w-0 shrink justify-end overflow-hidden">
          <Sparkline values={kpi.spark} tone={kpi.deltaTone} />
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2 text-[12.5px]">
        <span className={cn('flex shrink-0 items-center gap-0.5 font-semibold tnum', tone)}>
          <Arrow className="h-3.5 w-3.5" />
          {kpi.deltaText}
        </span>
        <span className="truncate text-muted-foreground">{kpi.compareText}</span>
      </div>
      <div className="mt-1 truncate text-[12.5px] text-muted-foreground/90">{kpi.subText}</div>
    </div>
  );
}

function RiskWatch({ bundle, className }: { bundle: Bundle; className?: string }) {
  const future = bundle.psi.filter((p) => p.hourOffset >= 0);
  const peak = future.reduce((a, b) => (b.psi > a.psi ? b : a), future[0]);
  const now = bundle.psi.filter((p) => p.hourOffset === 0);
  const worstNow = now.reduce((a, b) => (b.psi > a.psi ? b : a), now[0]);
  const siteLegend =
    bundle.persona.industry === 'insurance'
      ? 'Policyholder clusters'
      : bundle.persona.industry === 'automotive'
        ? 'Showrooms and stock yards'
        : 'Teal Energy stations';

  return (
    <section className={cn('card-surface p-6 animate-rise', className)} style={{ animationDelay: '300ms' }}>
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-[19px] font-semibold">Risk watch</h2>
          <p className="text-[13.5px] text-muted-foreground">Next 24 hours · air quality and rainfall across Singapore</p>
        </div>
        <div className="flex items-center gap-2">
          <Pill tone="risk"><Wind className="h-3 w-3" /> PSI {worstNow.psi} now → {peak.psi} peak · {peak.region}</Pill>
          <Pill tone="ai"><CloudRain className="h-3 w-3" /> {bundle.floods.length} flash-flood warnings</Pill>
        </div>
      </div>
      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-4 flex flex-col">
          <div className="text-[12.5px] font-semibold text-foreground/80">24-hour PSI by region</div>
          <div className="mt-1 h-[250px]">
            <PsiChart psi={bundle.psi} />
          </div>
          <div className="mt-1 flex items-center gap-4 text-[12px] text-muted-foreground">
            <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-[#ea580c]" />West</span>
            <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-[#f59e0b]" />Central</span>
            <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-[var(--chart-axis)] opacity-50" />Other regions</span>
          </div>
        </div>
        <div className="col-span-8 flex flex-col">
          <div className="relative rounded-xl bg-muted/60 px-2 pt-2">
            <SingaporeMap psi={bundle.psi} floods={bundle.floods} sites={bundle.sites} className="w-full" />
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#ea580c] opacity-80" />PSI over 150</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#f59e0b] opacity-80" />101–150</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-chart-1 opacity-50" />Moderate</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border-2 border-[#29b5e8] bg-[#29b5e8]/20" />Flood warning</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border-2 border-primary bg-card" />{siteLegend}</span>
          </div>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2 border-t pt-4">
        {bundle.floods.map((f) => (
          <span
            key={f.district}
            className={cn(
              'flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12.5px]',
              f.severity === 'high' ? 'bg-ai-soft font-semibold text-ai' : 'bg-secondary text-foreground/80',
            )}
          >
            <CloudRain className="h-3.5 w-3.5" />
            {f.district}
            <span className="font-mono text-[11.5px] opacity-75">{f.windowText}</span>
          </span>
        ))}
      </div>
    </section>
  );
}

function Decisions({
  industry,
  bundle,
  agentCampaign,
  managerCampaign,
  className,
}: {
  industry: IndustryId;
  bundle: Bundle;
  agentCampaign?: Campaign;
  managerCampaign?: Campaign;
  className?: string;
}) {
  const s1 = bundle.scenarios.find((s) => s.mode === 'investigate')!;
  const s2 = bundle.scenarios.find((s) => s.mode === 'agentic')!;
  const s2Live = agentCampaign?.status === 'LIVE';
  return (
    <section className={cn('card-surface flex flex-col p-6 animate-rise', className)} style={{ animationDelay: '330ms' }}>
      <h2 className="font-display text-[19px] font-semibold">Needs your decision</h2>
      <p className="text-[13.5px] text-muted-foreground">From this morning&apos;s brief</p>
      <div className="mt-4 flex flex-1 flex-col gap-3">
        <DecisionRow
          kicker={<Pill tone="risk"><Search className="h-3 w-3" /> Investigate</Pill>}
          title={s1.title}
          rule={s1.briefKicker}
          done={managerCampaign ? 'Campaign live' : undefined}
          href={managerCampaign ? `/${industry}/hub` : `/${industry}/investigate`}
          cta="Investigate"
        />
        <DecisionRow
          kicker={<Pill tone="ai"><Bot className="h-3 w-3" /> Approve agentic campaign</Pill>}
          title={s2.title}
          rule={agentCampaign ? `Matches ${s2.playbook} · ${money(agentCampaign.expectedValue)} net expected` : s2.ruleLine}
          done={s2Live ? 'Approved · live' : undefined}
          href={s2Live || !agentCampaign ? `/${industry}/hub` : `/${industry}/review/${agentCampaign.campaignId}`}
          cta="Review"
          ai
        />
      </div>
      <div className="mt-4 flex items-center justify-between border-t pt-3 text-[12.5px] text-muted-foreground">
        <span>Sized by the model, prepared by Teal Agent</span>
        <ModelChip name={bundle.model?.modelName} version={bundle.model?.modelVersion} />
      </div>
    </section>
  );
}

function DecisionRow({
  kicker,
  title,
  rule,
  href,
  cta,
  done,
  ai,
}: {
  kicker: React.ReactNode;
  title: string;
  rule: string;
  href: string;
  cta: string;
  done?: string;
  ai?: boolean;
}) {
  return (
    <div className={cn('rounded-xl border p-4', ai ? 'border-ai/25 bg-ai-soft/40' : 'bg-muted/50')}>
      {kicker}
      <div className="mt-2 text-[14.5px] font-semibold leading-snug">{title}</div>
      <div className="mt-1 text-[12px] font-medium uppercase tracking-[0.06em] text-muted-foreground">{rule}</div>
      <div className="mt-3 flex justify-end">
        {done ? (
          <Link href={href} className="flex items-center gap-1.5 text-[13px] font-semibold text-success">
            <CheckCircle2 className="h-4 w-4" /> {done}
          </Link>
        ) : (
          <Link
            href={href}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-[13.5px] font-semibold shadow-card transition hover:brightness-110',
              ai ? 'bg-ai text-white dark:text-[#03161a]' : 'bg-primary text-primary-foreground',
            )}
          >
            {cta} <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </div>
    </div>
  );
}

function Overnight({ bundle, className }: { bundle: Bundle; className?: string }) {
  return (
    <section className={cn('card-surface p-6 animate-rise', className)} style={{ animationDelay: '390ms' }}>
      <h2 className="font-display text-[19px] font-semibold">Prepared this morning</h2>
      <p className="text-[13.5px] text-muted-foreground">What ran in Snowflake, with real times (SGT)</p>
      <ol className="relative mt-4 space-y-4 pl-5 before:absolute before:bottom-2 before:left-[5px] before:top-2 before:w-px before:bg-border">
        {bundle.overnight.map((e) => (
          <li key={e.sort} className="relative">
            <span className="absolute -left-5 top-1 h-[11px] w-[11px] rounded-full border-2 border-primary bg-card" />
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-[12px] text-muted-foreground">{e.timeLabel}</span>
              <span className="text-[13.5px] font-semibold">{e.title}</span>
            </div>
            <div className="text-[12.5px] text-muted-foreground">{e.detail}</div>
          </li>
        ))}
      </ol>
    </section>
  );
}
