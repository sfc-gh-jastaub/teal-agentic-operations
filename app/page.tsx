'use client';

import { SampleRibbon } from '@/components/sample-ribbon';
import { SingaporeMap } from '@/components/sg-map';
import { ThemeToggle } from '@/components/theme-toggle';
import { Avatar, BUSINESS_ICON, TealMark } from '@/components/ui-bits';
import { usePersonas, usePrefetchBundles } from '@/lib/hooks';
import { demoDateLong, money } from '@/lib/money';
import { SAMPLE } from '@/lib/sample';
import { INDUSTRIES } from '@/lib/types';
import { ArrowRight, Loader2, Snowflake } from 'lucide-react';
import Link from 'next/link';
import { useEffect } from 'react';

const LOOP = ['Sense', 'Size', 'Select', 'Act', 'Measure'];

export default function Landing() {
  const { data, error, isPending } = usePersonas();
  const prefetch = usePrefetchBundles(INDUSTRIES);
  useEffect(() => {
    prefetch();
    // Warm once on arrival so the first click is instant.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="banner-ink relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute -right-[8%] top-[6%] w-[62%] opacity-50" aria-hidden="true">
        <SingaporeMap psi={[]} floods={[]} sites={[]} showPsi={false} className="w-full" />
      </div>

      <div className="relative mx-auto flex min-h-screen max-w-[1320px] flex-col px-10 py-8">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <TealMark className="h-10 w-10" />
            <div>
              <div className="font-display text-[18px] font-semibold text-white">Teal Enterprises</div>
              <div className="text-[12.5px] text-ink-muted">Agentic Operations · Singapore</div>
            </div>
          </div>
          <div className="flex items-center gap-3 text-ink-muted [&_button:hover]:bg-white/10 [&_button:hover]:text-white">
            <span className="flex items-center gap-1.5 text-[12.5px]">
              <Snowflake className="h-4 w-4 text-ai-bright" /> Powered by Snowflake
            </span>
            <ThemeToggle />
          </div>
        </header>
        <SampleRibbon onInk className="mt-6 max-w-[900px]" />

        <section className="mt-[9vh] max-w-[760px] animate-rise">
          <div className="text-[13px] font-semibold uppercase tracking-[0.18em] text-[#99f6e4]">{demoDateLong()} · 07:15</div>
          <h1 className="mt-4 font-display text-[60px] font-bold leading-[1.02] text-white">
            One decision loop.
            <br />
            Three businesses.
          </h1>
          <p className="mt-5 max-w-[620px] text-[17px] leading-relaxed text-ink-muted">
            Every morning the AI brief flags what needs you. Investigate when it needs judgement. Approve when the agent has
            already done the work.
          </p>
          <div className="mt-6 flex items-center gap-2">
            {LOOP.map((s, i) => (
              <span key={s} className="flex items-center gap-2">
                <span className="rounded-full bg-white/[0.08] px-3.5 py-1.5 text-[13px] font-semibold text-white ring-1 ring-white/15">
                  {s}
                </span>
                {i < LOOP.length - 1 && <ArrowRight className="h-3.5 w-3.5 text-brand" />}
              </span>
            ))}
          </div>
        </section>

        <section className="mt-auto pb-4 pt-12">
          <div className="mb-4 text-[12px] font-semibold uppercase tracking-[0.16em] text-ink-muted">Choose a business</div>
          {error ? (
            <div className="rounded-2xl bg-white/[0.06] p-6 text-[14px] text-[#fecaca] ring-1 ring-white/10">{error.message}</div>
          ) : isPending ? (
            <div className="flex items-center gap-2 text-[14px] text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin" /> {SAMPLE ? 'Loading the sample…' : 'Connecting to Snowflake…'}
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-5">
              {data!.map(({ persona: p, open, atStake }, i) => {
                const Icon = BUSINESS_ICON[p.industry];
                return (
                  <Link
                    key={p.industry}
                    href={`/${p.industry}`}
                    className="group relative flex flex-col rounded-2xl bg-white/[0.07] p-6 ring-1 ring-white/15 backdrop-blur-xl transition duration-300 hover:-translate-y-1 hover:bg-white/[0.11] hover:ring-brand/60 animate-rise"
                    style={{ animationDelay: `${150 + i * 90}ms` }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="grid h-12 w-12 place-items-center rounded-xl bg-white text-primary shadow-card">
                        <Icon className="h-6 w-6" />
                      </span>
                      <span className="rounded-full bg-white/10 px-3 py-1 text-[12px] font-semibold text-white">{p.business}</span>
                    </div>
                    <div className="mt-5 font-display text-[24px] font-semibold text-white">{p.brand}</div>
                    <div className="text-[13.5px] text-ink-muted">{p.tagline}</div>
                    <div className="mt-5 flex items-center gap-3">
                      <Avatar initials={p.initials} className="h-10 w-10" />
                      <div className="min-w-0">
                        <div className="text-[14.5px] font-semibold text-white">{p.personaName}</div>
                        <div className="truncate text-[12.5px] text-ink-muted">{p.personaTitle}</div>
                      </div>
                    </div>
                    <div className="mt-2 text-[12.5px] text-ink-muted">{p.scopeLine}</div>
                    <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-4">
                      <div>
                        <div className="text-[13.5px] font-semibold text-white">
                          {open} decision{open === 1 ? '' : 's'} waiting
                        </div>
                        <div className="text-[12.5px] text-ink-muted">{money(atStake)} at stake this morning</div>
                      </div>
                      <span className="flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-[13.5px] font-semibold text-ink transition group-hover:brightness-110">
                        Start as {p.firstName} <ArrowRight className="h-4 w-4" />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
