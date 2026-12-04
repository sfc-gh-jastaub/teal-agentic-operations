'use client';

import { CheckCircle2, X } from 'lucide-react';
import { createContext, useCallback, useContext, useState } from 'react';

interface Toast {
  id: number;
  title: string;
  detail?: string;
}

const ToastContext = createContext<(t: Omit<Toast, 'id'>) => void>(() => {});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((t: Omit<Toast, 'id'>) => {
    const id = Date.now() + Math.random();
    setToasts((all) => [...all, { ...t, id }]);
    setTimeout(() => setToasts((all) => all.filter((x) => x.id !== id)), 5200);
  }, []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-6 right-6 z-[80] flex w-[380px] flex-col gap-3" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="glass-ink pointer-events-auto flex items-start gap-3 rounded-xl border border-white/10 p-4 shadow-lift animate-in fade-in slide-in-from-bottom-2"
          >
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
            <div className="min-w-0 flex-1">
              <div className="font-display text-[15px] font-semibold">{t.title}</div>
              {t.detail && <div className="mt-0.5 text-[13px] text-ink-muted">{t.detail}</div>}
            </div>
            <button
              type="button"
              aria-label="Dismiss"
              className="rounded p-0.5 text-ink-muted hover:text-white"
              onClick={() => setToasts((all) => all.filter((x) => x.id !== t.id))}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
