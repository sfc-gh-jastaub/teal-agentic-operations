'use client';

import { GUIDE_URL, SAMPLE } from '@/lib/sample';
import { cn } from '@/lib/utils';
import { ArrowUpRight, FlaskConical } from 'lucide-react';

/** Shown on every screen of the static sample: what is recorded, and that nothing leaves the browser. */
export function SampleRibbon({ className, onInk }: { className?: string; onInk?: boolean }) {
  if (!SAMPLE) return null;
  return (
    <div
      role="note"
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-4 py-2 text-[12.5px]',
        onInk ? 'bg-white/[0.07] text-ink-muted ring-1 ring-white/15' : 'border border-dashed border-ai/40 bg-ai-soft/40 text-muted-foreground',
        className,
      )}
    >
      <span className={cn('flex items-center gap-1.5 font-semibold', onInk ? 'text-white' : 'text-ai')}>
        <FlaskConical className="h-3.5 w-3.5" /> Static sample
      </span>
      <span className="min-w-0 flex-1">
        Data and AI answers were recorded from a live run on Snowflake and replay here. Approvals stay in this browser.
        <span className="lg:hidden"> Best on a laptop-sized screen.</span>
      </span>
      <a
        href={GUIDE_URL}
        className={cn('flex shrink-0 items-center gap-1 font-semibold hover:underline', onInk ? 'text-white' : 'text-ai')}
      >
        About this demo <ArrowUpRight className="h-3.5 w-3.5" />
      </a>
    </div>
  );
}
