'use client';

import { ThemeToggle } from '@/components/theme-toggle';
import { SampleRibbon } from '@/components/sample-ribbon';
import { UnderTheHood } from '@/components/under-the-hood';
import { Avatar, BUSINESS_ICON, TealMark } from '@/components/ui-bits';
import { useToast } from '@/components/toast';
import { campaignsKey, postJson, useBundle, useCampaigns } from '@/lib/hooks';
import type { IndustryId } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  ChevronsLeft,
  ChevronsRight,
  CloudRain,
  Cpu,
  LayoutDashboard,
  type LucideIcon,
  RadioTower,
  RotateCcw,
  Snowflake,
  Wind,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

const EXPANDED = 264;
const COLLAPSED = 76;

export function AppShell({ industry, children }: { industry: IndustryId; children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    setCollapsed(localStorage.getItem('sidebar') === 'collapsed');
  }, []);
  const toggle = () => {
    setCollapsed((c) => {
      localStorage.setItem('sidebar', c ? 'open' : 'collapsed');
      return !c;
    });
  };
  const width = collapsed ? COLLAPSED : EXPANDED;

  return (
    <div className="app-canvas min-h-screen">
      <Sidebar industry={industry} collapsed={collapsed} onToggle={toggle} width={width} />
      <main className="min-h-screen transition-[padding] duration-300" style={{ paddingLeft: width }}>
        <div className="mx-auto max-w-[1480px] px-7 pb-16 pt-6">
          <SampleRibbon className="mb-4" />
          {children}
        </div>
      </main>
    </div>
  );
}

function Sidebar({
  industry,
  collapsed,
  onToggle,
  width,
}: {
  industry: IndustryId;
  collapsed: boolean;
  onToggle: () => void;
  width: number;
}) {
  const pathname = usePathname();
  const { data: bundle } = useBundle(industry);
  const { data: campaigns } = useCampaigns(industry);
  const [hood, setHood] = useState(false);
  const awaiting = campaigns?.filter((c) => c.status === 'AWAITING_APPROVAL').length ?? 0;
  const persona = bundle?.persona;
  const BizIcon = BUSINESS_ICON[industry];
  const base = `/${industry}`;
  const haze = bundle?.scenarios.find((s) => s.mode === 'investigate');
  const flood = bundle?.scenarios.find((s) => s.mode === 'agentic');
  const floodId = bundle?.stack.floodCampaignId ?? `${industry.slice(0, 3).toUpperCase()}-FLOOD`;
  const floodAwaiting = campaigns?.some((c) => c.campaignId === floodId && c.status === 'AWAITING_APPROVAL');

  const items: { href: string; label: string; icon: LucideIcon; active: boolean; badge?: number; tag?: string }[] = [
    { href: base, label: 'Operations Dashboard', icon: LayoutDashboard, active: pathname === base },
    {
      href: `${base}/hub`,
      label: 'Agentic Campaign Hub',
      icon: RadioTower,
      active: pathname.startsWith(`${base}/hub`),
      badge: awaiting || undefined,
    },
    {
      href: `${base}/investigate`,
      label: haze?.navLabel ?? 'Haze',
      icon: Wind,
      active: pathname.startsWith(`${base}/investigate`),
      tag: 'You',
    },
    {
      href: `${base}/review/${floodId}`,
      label: flood?.navLabel ?? 'Flood Warning',
      icon: CloudRain,
      active: pathname.startsWith(`${base}/review`),
      tag: floodAwaiting ? 'Agent' : undefined,
    },
  ];

  return (
    <aside
      className="glass-ink fixed inset-y-0 left-0 z-40 flex flex-col border-r border-white/[0.06] transition-[width] duration-300"
      style={{ width }}
    >
      <div className={cn('flex items-center gap-3 px-5 pb-5 pt-6', collapsed && 'justify-center px-0')}>
        <TealMark className="h-9 w-9 shrink-0" />
        {!collapsed && (
          <div className="min-w-0">
            <div className="font-display text-[16px] font-semibold leading-tight text-white">Teal Enterprises</div>
            <div className="text-[12px] text-ink-muted">Agentic Operations</div>
          </div>
        )}
      </div>

      <div className={cn('px-4', collapsed && 'px-3')}>
        <Link
          href="/"
          title="Switch business"
          className={cn(
            'group flex items-center gap-3 rounded-xl bg-white/[0.06] p-3 ring-1 ring-white/10 transition hover:bg-white/10',
            collapsed && 'justify-center p-2',
          )}
        >
          <Avatar initials={persona?.initials ?? '··'} className="h-9 w-9" />
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13.5px] font-semibold text-white">{persona?.personaName ?? 'Loading…'}</div>
              <div className="flex items-center gap-1.5 truncate text-[12px] text-ink-muted">
                <BizIcon className="h-3 w-3 shrink-0" />
                <span className="truncate">{persona?.brand}</span>
              </div>
            </div>
          )}
          {!collapsed && <ArrowLeftRight className="h-4 w-4 text-ink-muted opacity-0 transition group-hover:opacity-100" />}
        </Link>
      </div>

      <nav className={cn('mt-6 flex flex-col gap-1 px-3')} aria-label="Main">
        {!collapsed && (
          <div className="mb-1 px-3 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-ink-muted/80">Today</div>
        )}
        {items.map((it) => (
          <Link
            key={it.href}
            href={it.href}
            title={collapsed ? it.label : undefined}
            className={cn(
              'relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-[14px] text-ink-foreground/80 transition hover:bg-white/[0.07] hover:text-white',
              it.active && 'bg-white/[0.11] font-medium text-white',
              collapsed && 'justify-center px-0',
            )}
          >
            {it.active && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-brand" />}
            <it.icon className="h-[18px] w-[18px] shrink-0" />
            {!collapsed && <span className="min-w-0 flex-1 truncate">{it.label}</span>}
            {!collapsed && it.tag && (
              <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                {it.tag}
              </span>
            )}
            {it.badge ? (
              <span
                className={cn(
                  'grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-bold text-ink',
                  collapsed && 'absolute right-2 top-1',
                )}
              >
                {it.badge}
              </span>
            ) : null}
          </Link>
        ))}
      </nav>

      <div className="mt-auto flex flex-col gap-3 px-4 pb-5">
        <button
          type="button"
          onClick={() => setHood(true)}
          title={collapsed ? 'Under the hood' : undefined}
          className={cn(
            'flex items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] text-ink-muted ring-1 ring-white/10 transition hover:bg-white/[0.07] hover:text-white',
            collapsed && 'justify-center px-0',
          )}
        >
          <Cpu className="h-3.5 w-3.5 text-ai-bright" />
          {!collapsed && 'Under the hood'}
        </button>
        {!collapsed && <ResetDemo industry={industry} />}
        <div className={cn('flex items-center gap-1', collapsed ? 'flex-col' : 'justify-between')}>
          <span
            className={cn('flex items-center gap-1.5 text-[11.5px] text-ink-muted', collapsed && 'hidden')}
            title="Runs on Snowflake App Runtime"
          >
            <Snowflake className="h-3.5 w-3.5 text-ai-bright" /> Powered by Snowflake
          </span>
          <div className="flex items-center gap-0.5 text-ink-muted [&_button:hover]:bg-white/10 [&_button:hover]:text-white">
            <ThemeToggle />
            <button
              type="button"
              onClick={onToggle}
              aria-label={collapsed ? 'Expand menu' : 'Collapse menu'}
              className="grid h-9 w-9 place-items-center rounded-md"
            >
              {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>
      {bundle && <UnderTheHood open={hood} onOpenChange={setHood} bundle={bundle} />}
    </aside>
  );
}

/** Two clicks so it never fires by accident mid-demo. */
function ResetDemo({ industry }: { industry: IndustryId }) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const toast = useToast();
  const router = useRouter();

  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3500);
    return () => clearTimeout(t);
  }, [armed]);

  async function reset() {
    if (!armed) return setArmed(true);
    setBusy(true);
    try {
      await postJson('/api/reset', { industry });
      await qc.invalidateQueries({ queryKey: campaignsKey(industry) });
      await qc.invalidateQueries({ queryKey: ['personas'] });
      toast({ title: 'Demo reset', detail: 'The Hub is back to this morning.' });
      router.push(`/${industry}`);
    } catch (e) {
      toast({ title: 'Reset failed', detail: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(false);
      setArmed(false);
    }
  }

  return (
    <button
      type="button"
      onClick={reset}
      disabled={busy}
      className={cn(
        'flex items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] text-ink-muted ring-1 ring-white/10 transition hover:bg-white/[0.07] hover:text-white',
        armed && 'bg-white/10 text-white ring-brand/60',
      )}
    >
      <RotateCcw className={cn('h-3.5 w-3.5', busy && 'animate-spin')} />
      {busy ? 'Resetting…' : armed ? 'Click again to reset' : 'Reset demo'}
    </button>
  );
}
