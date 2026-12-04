'use client';

import { BUSINESS_ICON } from '@/components/ui-bits';
import type { IndustryId } from '@/lib/types';
import { cn } from '@/lib/utils';

/** The ink-glass page header every screen opens with. */
export function PageBanner({
  industry,
  brand,
  title,
  subtitle,
  badge,
  right,
  children,
  className,
}: {
  industry: IndustryId;
  brand?: string;
  title: string;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  right?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  const Icon = BUSINESS_ICON[industry];
  return (
    <header className={cn('banner-ink relative overflow-hidden rounded-2xl px-7 py-6 shadow-lift animate-rise', className)}>
      <div className="flex items-center justify-between gap-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-[27px] font-semibold leading-tight text-white">{title}</h1>
            {badge}
          </div>
          {subtitle && <p className="mt-1.5 text-[14px] text-ink-muted">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {right}
          {brand && (
            <span className="flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 font-display text-[15px] font-bold text-ink shadow-card">
              <Icon className="h-[18px] w-[18px] text-primary" />
              {brand}
            </span>
          )}
        </div>
      </div>
      {children && <div className="mt-5">{children}</div>}
    </header>
  );
}

export function BannerBadge({ children, tone = 'brand' }: { children: React.ReactNode; tone?: 'brand' | 'risk' | 'ai' }) {
  const cls =
    tone === 'risk'
      ? 'bg-[#f59e0b]/20 text-[#fcd34d] ring-[#f59e0b]/40'
      : tone === 'ai'
        ? 'bg-[#29b5e8]/20 text-[#9fe0f7] ring-[#29b5e8]/40'
        : 'bg-brand/20 text-[#99f6e4] ring-brand/40';
  return (
    <span className={cn('rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold uppercase tracking-wider ring-1', cls)}>
      {children}
    </span>
  );
}
