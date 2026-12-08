'use client';

/**
 * Under the hood: how data moves through Snowflake to the decisions in this app, as one continuous flow.
 *
 *   business + external data → landing tables → processed data ← rules
 *   processed data → semantic view → Cortex Agent → campaign activation and the React app
 *   processed data → ML forecast → React app;  processed data → AI_COMPLETE → React app
 *   React app → email
 *
 * Edges are SVG paths with marching dashes and particles that never stop; nodes are HTML laid over
 * the same coordinate space (viewBox W×H, positioned by percentage).
 */
import type { Bundle, Campaign, IndustryId } from '@/lib/types';
import { cn } from '@/lib/utils';
import {
  AppWindow,
  BrainCircuit,
  Bot,
  CloudRain,
  Database,
  HardDriveDownload,
  Layers,
  ListChecks,
  type LucideIcon,
  Mail,
  Megaphone,
  Network,
  Sparkles,
  Wind,
} from 'lucide-react';

const W = 1400;
const H = 850;
/** Rows. A label goes above its icon wherever a line would otherwise cross it. */
const TOP = 265;
const MID = 470;
const BOT = 675;

type Tone = 'source' | 'data' | 'rules' | 'ai' | 'act';
type NodeId = 'business' | 'psi' | 'flood' | 'landing' | 'rules' | 'processed' | 'sv' | 'ml' | 'aic' | 'agent' | 'campaign' | 'app' | 'email';

interface FlowNode {
  id: NodeId;
  x: number;
  y: number;
  icon: LucideIcon;
  tone: Tone;
  title: string;
  object: string;
  figure?: string;
  /** Label above the icon instead of below, to keep lines off text. */
  above?: boolean;
}

const STROKE: Record<Tone, string> = {
  source: 'var(--muted-foreground)',
  data: 'var(--primary)',
  rules: 'var(--warning)',
  ai: 'var(--ai-bright)',
  act: 'var(--success)',
};

const RING: Record<Tone, string> = {
  source: 'ring-border text-muted-foreground',
  data: 'ring-primary/45 text-primary',
  rules: 'ring-warning/50 text-warning',
  ai: 'ring-ai-bright/60 text-ai',
  act: 'ring-success/50 text-success',
};

/** Column bands, left to right. */
const BANDS = [
  { x: 18, w: 164, label: 'Sources', fill: 'var(--muted-foreground)' },
  { x: 198, w: 430, label: 'Into Snowflake · TEAL_OPS', fill: 'var(--primary)' },
  { x: 644, w: 402, label: 'Intelligence', fill: 'var(--ai-bright)' },
  { x: 1062, w: 320, label: 'Activation', fill: 'var(--success)' },
] as const;

/**
 * [from, to, tone of the flow along it]. The React app takes in the agent, the forecast and AI_COMPLETE, and
 * activates campaigns, which send the email.
 */
const EDGES: [NodeId, NodeId, Tone][] = [
  ['business', 'landing', 'data'],
  ['psi', 'landing', 'data'],
  ['flood', 'landing', 'data'],
  ['landing', 'processed', 'data'],
  ['rules', 'processed', 'rules'],
  ['processed', 'sv', 'data'],
  ['processed', 'ml', 'ai'],
  ['processed', 'aic', 'ai'],
  ['sv', 'agent', 'ai'],
  ['agent', 'app', 'act'],
  ['ml', 'app', 'ai'],
  ['aic', 'app', 'ai'],
  ['app', 'campaign', 'act'],
  ['campaign', 'email', 'act'],
];

const BUSINESS_TABLES: Record<IndustryId, string> = {
  insurance: 'INS_POLICYHOLDERS · INS_DAILY',
  automotive: 'AUT_CUSTOMERS · AUT_STOCK',
  energy: 'ENE_STATIONS · ENE_DELIVERIES',
};

function nodesFor(industry: IndustryId, bundle: Bundle, campaigns: Campaign[]): FlowNode[] {
  const peak = Math.max(0, ...bundle.psi.filter((p) => p.hourOffset >= 0).map((p) => p.psi));
  const playbook = bundle.scenarios.find((s) => s.mode === 'agentic')?.playbook;
  const m = bundle.model;
  const live = campaigns.filter((c) => c.status === 'LIVE').length;
  const awaiting = campaigns.filter((c) => c.status === 'AWAITING_APPROVAL').length;
  const short = (fqn: string) => fqn.split('.').at(-1) ?? fqn;
  return [
    { id: 'business', x: 100, y: TOP, above: true, icon: Database, tone: 'source', title: 'Business data', object: BUSINESS_TABLES[industry], figure: bundle.persona.scopeLine },
    { id: 'psi', x: 100, y: MID, icon: Wind, tone: 'source', title: 'NEA PSI forecast', object: 'PSI_FORECAST · external', figure: `Peak PSI ${Math.round(peak)}` },
    { id: 'flood', x: 100, y: BOT, icon: CloudRain, tone: 'source', title: 'PUB flood warnings', object: 'FLOOD_WARNINGS · external', figure: `${bundle.floods.length} warnings today` },
    { id: 'landing', x: 310, y: MID, icon: HardDriveDownload, tone: 'data', title: 'Landing tables', object: 'TEAL_OPS.DATA · CORE', figure: 'Landed as delivered' },
    { id: 'rules', x: 520, y: TOP, above: true, icon: ListChecks, tone: 'rules', title: 'Rules', object: 'PLAYBOOKS · NBA_POLICY', figure: playbook ?? 'Playbooks and actions' },
    { id: 'processed', x: 520, y: MID, icon: Layers, tone: 'data', title: 'Processed data', object: 'ENTITY_RISK · PLAN_OPTIONS', figure: 'Scored, segmented, priced' },
    { id: 'sv', x: 735, y: TOP, icon: Network, tone: 'ai', title: 'Semantic view', object: short(bundle.stack.semanticView), figure: `${bundle.kpis.length} KPIs · Ask` },
    { id: 'ml', x: 735, y: MID, icon: BrainCircuit, tone: 'ai', title: 'ML forecast', object: m ? `${short(m.modelName)} ${m.modelVersion}` : 'Model Registry', figure: m ? `XGBoost · AUC ${m.holdoutAuc.toFixed(2)}` : undefined },
    { id: 'aic', x: 735, y: BOT, icon: Sparkles, tone: 'ai', title: 'AI_COMPLETE', object: 'Cortex AI function', figure: `${bundle.brief?.model ?? 'claude-sonnet-4-5'} · brief, drafts` },
    { id: 'agent', x: 945, y: TOP, above: true, icon: Bot, tone: 'ai', title: 'Cortex Agent', object: short(bundle.stack.agent), figure: '7 tools · never sends' },
    { id: 'app', x: 1130, y: MID, icon: AppWindow, tone: 'act', title: 'React app', object: 'Snowflake App Runtime', figure: 'This app' },
    { id: 'campaign', x: 1300, y: MID, above: true, icon: Megaphone, tone: 'act', title: 'Campaign activation', object: 'CAMPAIGNS · SEND_LOG', figure: `${live} live · ${awaiting} awaiting` },
    { id: 'email', x: 1300, y: BOT, icon: Mail, tone: 'act', title: 'Email', object: 'Per recipient', figure: 'After you approve' },
  ];
}

/** Centre to centre; nodes sit on top, so the ends are hidden under them. Leaves and arrives level. */
function pathOf(a: FlowNode, b: FlowNode): string {
  if (Math.abs(a.x - b.x) < 8) return `M ${a.x} ${a.y} L ${b.x} ${b.y}`;
  const mx = (a.x + b.x) / 2;
  return `M ${a.x} ${a.y} C ${mx} ${a.y}, ${mx} ${b.y}, ${b.x} ${b.y}`;
}

export function DataFlow({ industry, bundle, campaigns }: { industry: IndustryId; bundle: Bundle; campaigns: Campaign[] }) {
  const nodes = nodesFor(industry, bundle, campaigns);
  const at = (id: NodeId) => nodes.find((n) => n.id === id)!;
  const edges = EDGES.map(([from, to, tone], i) => {
    const a = at(from);
    const b = at(to);
    const length = Math.hypot(b.x - a.x, b.y - a.y) * 1.1;
    return { key: `${from}-${to}`, d: pathOf(a, b), tone, i, dur: Math.max(1.6, length / 120) };
  });

  return (
    <div className="relative w-full" style={{ aspectRatio: `${W} / ${H}` }} role="img" aria-label="Data flow from business and external data through Snowflake to the app, campaigns and email">
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full" aria-hidden="true">
        {BANDS.map((b) => (
          <rect
            key={b.label}
            x={b.x}
            y={10}
            width={b.w}
            height={H - 20}
            rx={22}
            style={{ fill: `color-mix(in oklab, ${b.fill} 6%, transparent)`, stroke: `color-mix(in oklab, ${b.fill} 18%, transparent)` }}
          />
        ))}
        {edges.map((e) => (
          <g key={e.key}>
            <path d={e.d} fill="none" strokeWidth={2} style={{ stroke: `color-mix(in oklab, ${STROKE[e.tone]} 22%, transparent)` }} />
            <path
              d={e.d}
              fill="none"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeDasharray="2 10"
              className="animate-flow"
              style={{ stroke: STROKE[e.tone], animationDelay: `${-e.i * 0.15}s` }}
            />
          </g>
        ))}
        <g className="flow-particles">
          {edges.flatMap((e) =>
            [0, 1, 2].map((k) => (
              <circle key={`${e.key}-${k}`} r={4.5} style={{ fill: STROKE[e.tone] }} opacity={0.9}>
                <animateMotion dur={`${e.dur}s`} begin={`${-(k * e.dur) / 3 - e.i * 0.2}s`} repeatCount="indefinite" path={e.d} />
              </circle>
            )),
          )}
        </g>
      </svg>

      {BANDS.map((b) => (
        <div
          key={b.label}
          className="absolute text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground"
          style={{ left: `${((b.x + 16) / W) * 100}%`, top: `${(26 / H) * 100}%` }}
        >
          {b.label}
        </div>
      ))}

      {nodes.map((n) => {
        const label = (
          <span className={cn('flex flex-col items-center', n.above ? 'mb-2' : 'mt-2')}>
            <span className="text-[13px] font-semibold leading-tight text-foreground">{n.title}</span>
            <span className="mt-0.5 line-clamp-2 font-mono text-[10.5px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">{n.object}</span>
            {n.figure && <span className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-foreground/75">{n.figure}</span>}
          </span>
        );
        return (
          <div
            key={n.id}
            className="absolute flex w-[128px] flex-col items-center text-center"
            // The icon's centre sits on (x, y), whichever side the label is on.
            style={{
              left: `${(n.x / W) * 100}%`,
              top: `${(n.y / H) * 100}%`,
              transform: n.above ? 'translate(-50%, calc(-100% + 26px))' : 'translate(-50%, -26px)',
            }}
          >
            {n.above && label}
            <span className={cn('grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full bg-card shadow-card ring-2', RING[n.tone])}>
              <n.icon className="h-[22px] w-[22px]" />
            </span>
            {!n.above && label}
          </div>
        );
      })}
    </div>
  );
}

const LEGEND: { tone: Tone; label: string }[] = [
  { tone: 'data', label: 'Data' },
  { tone: 'rules', label: 'Rules' },
  { tone: 'ai', label: 'AI' },
  { tone: 'act', label: 'Activation' },
];

export function FlowLegend() {
  return (
    <div className="flex flex-wrap items-center gap-3 text-[12px] text-muted-foreground">
      {LEGEND.map((l) => (
        <span key={l.tone} className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full" style={{ background: STROKE[l.tone] }} />
          {l.label}
        </span>
      ))}
    </div>
  );
}
