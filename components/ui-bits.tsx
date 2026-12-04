'use client';

/** Small shared pieces: brand mark, pills, AI chip, section headings, icons by name. */
import type { IndustryId } from '@/lib/types';
import { cn } from '@/lib/utils';
import {
  AlertTriangle,
  ArrowUpFromLine,
  Ban,
  CalendarClock,
  Car,
  CarFront,
  Check,
  Clock,
  Cpu,
  Fuel,
  Lock,
  type LucideIcon,
  Pause,
  Phone,
  Pill as PillIcon,
  Repeat,
  Shield,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Store,
  Tag,
  Truck,
  Umbrella,
  Wind,
  Zap,
} from 'lucide-react';

export function TealMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="teal-mark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2DD4BF" />
          <stop offset="1" stopColor="#0B7A75" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#teal-mark)" />
      <path d="M8.5 10.5h15" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <path d="M16 10.5v6.2c0 3.1 2.2 5.3 5.4 5.6" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" />
      <circle cx="11" cy="21.6" r="2.1" fill="#fff" opacity="0.85" />
    </svg>
  );
}

export const BUSINESS_ICON: Record<IndustryId, LucideIcon> = {
  insurance: ShieldCheck,
  automotive: CarFront,
  energy: Fuel,
};

const NAMED: Record<string, LucideIcon> = {
  shield: Shield,
  pill: PillIcon,
  stethoscope: Stethoscope,
  ban: Ban,
  alert: AlertTriangle,
  umbrella: Umbrella,
  truck: Truck,
  wind: Wind,
  tag: Tag,
  car: Car,
  'arrow-up': ArrowUpFromLine,
  calendar: CalendarClock,
  phone: Phone,
  store: Store,
  repeat: Repeat,
  zap: Zap,
  check: Check,
  clock: Clock,
  pause: Pause,
  lock: Lock,
};

export function NamedIcon({ name, className }: { name: string; className?: string }) {
  const Icon = NAMED[name] ?? Sparkles;
  return <Icon className={className} />;
}

type Tone = 'risk' | 'ai' | 'good' | 'neutral' | 'critical' | 'brand' | 'onInk';

const TONES: Record<Tone, string> = {
  risk: 'bg-warning-soft text-warning',
  ai: 'bg-ai-soft text-ai',
  good: 'bg-success-soft text-success',
  neutral: 'bg-secondary text-muted-foreground',
  critical: 'bg-critical-soft text-critical',
  brand: 'bg-accent text-accent-foreground',
  onInk: 'bg-white/10 text-ink-foreground ring-1 ring-white/15',
};

export function Pill({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: Tone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold tracking-wide',
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Names the real Snowflake feature behind an AI-written piece of text. */
export function AiChip({ model, className, label = 'Cortex AI_COMPLETE' }: { model?: string; className?: string; label?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-ai-soft px-2.5 py-0.5 text-[11.5px] font-semibold text-ai',
        className,
      )}
    >
      <Sparkles className="h-3 w-3" />
      {label}
      {model && <span className="font-mono font-normal opacity-80">· {model}</span>}
    </span>
  );
}

/** Names the registered model (Snowflake Model Registry) behind a number. */
export function ModelChip({ name, version, auc, className }: { name?: string; version?: string; auc?: number; className?: string }) {
  if (!name) return null;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-accent px-2.5 py-0.5 text-[11.5px] font-semibold text-accent-foreground',
        className,
      )}
      title={`${name} ${version ?? ''} · Snowflake Model Registry`}
    >
      <Cpu className="h-3 w-3" />
      {name.split('.').at(-1)} {version}
      {auc ? <span className="font-mono font-normal opacity-80">· AUC {auc.toFixed(2)}</span> : null}
    </span>
  );
}

export function SectionHeading({
  step,
  title,
  sub,
  right,
  className,
}: {
  step?: string;
  title: string;
  sub?: string;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('mb-4 flex items-end justify-between gap-4', className)}>
      <div className="min-w-0">
        {step && (
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">{step}</div>
        )}
        <h2 className="font-display text-[19px] font-semibold leading-tight">{title}</h2>
        {sub && <p className="mt-1 text-[13.5px] text-muted-foreground">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function Avatar({ initials, className }: { initials: string; className?: string }) {
  return (
    <span
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#2dd4bf] to-[#0b7a75] font-display text-[13px] font-bold text-white ring-2 ring-white/20',
        className,
      )}
    >
      {initials}
    </span>
  );
}
