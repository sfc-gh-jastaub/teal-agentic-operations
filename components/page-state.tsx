'use client';

import { AlertTriangle, Loader2 } from 'lucide-react';

export function PageLoading({ label = 'Loading from Snowflake…' }: { label?: string }) {
  return (
    <div className="flex flex-col gap-5">
      <div className="banner-ink h-[104px] rounded-2xl opacity-90" />
      <div className="grid grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card-surface h-[132px] animate-pulse" />
        ))}
      </div>
      <div className="flex items-center gap-2 text-[13.5px] text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-primary" /> {label}
      </div>
    </div>
  );
}

export function PageError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card-surface mx-auto mt-16 max-w-lg p-8 text-center">
      <AlertTriangle className="mx-auto h-8 w-8 text-warning" />
      <h2 className="mt-3 font-display text-[20px] font-semibold">Could not load the demo data</h2>
      <p className="mt-1 text-[14px] text-muted-foreground">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-5 rounded-lg bg-primary px-5 py-2 text-[14px] font-semibold text-primary-foreground"
        >
          Try again
        </button>
      )}
    </div>
  );
}
