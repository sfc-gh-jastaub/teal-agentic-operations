'use client';

/** Client data hooks. The bundle is read once per business and kept; campaigns are always fresh. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AgentEvent } from './agent-stream';
import { SAMPLE, sampleJson, sampleStream } from './sample';
import type { Bundle, Campaign, IndustryId, PersonaCard, Run } from './types';

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  if (SAMPLE) return sampleJson<T>(url, init);
  const r = await fetch(url, init);
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((body as { error?: string }).error ?? 'Request failed');
  return body as T;
}

export const postJson = <T,>(url: string, payload: unknown) =>
  getJson<T>(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });

export const bundleKey = (industry: IndustryId) => ['bundle', industry] as const;
export const campaignsKey = (industry: IndustryId) => ['campaigns', industry] as const;

export function useBundle(industry: IndustryId) {
  return useQuery({
    queryKey: bundleKey(industry),
    queryFn: () => getJson<Bundle>(`/api/bundle/${industry}`),
    staleTime: Infinity,
  });
}

export function useCampaigns(industry: IndustryId) {
  return useQuery({
    queryKey: campaignsKey(industry),
    queryFn: () => getJson<Campaign[]>(`/api/campaigns/${industry}`),
    staleTime: 0,
  });
}

export function usePersonas() {
  return useQuery({ queryKey: ['personas'], queryFn: () => getJson<PersonaCard[]>('/api/personas') });
}

export const runKey = (runId?: string | null) => ['run', runId ?? 'none'] as const;

export function useRun(runId?: string | null) {
  return useQuery({
    queryKey: runKey(runId),
    queryFn: () => getJson<Run>(`/api/runs/${runId}`),
    enabled: Boolean(runId),
    staleTime: 30_000,
  });
}

/** POST and read our text/event-stream of AgentEvents until it ends. */
export async function streamPost(
  url: string,
  payload: unknown,
  onEvent: (e: AgentEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (SAMPLE) return sampleStream(url, payload, onEvent, signal);
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  if (!r.ok || !r.body) {
    const body = (await r.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? 'Request failed');
  }
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let cut: number;
    while ((cut = buffer.indexOf('\n\n')) >= 0) {
      const line = buffer.slice(0, cut).trim();
      buffer = buffer.slice(cut + 2);
      if (line.startsWith('data:')) onEvent(JSON.parse(line.slice(5)) as AgentEvent);
    }
  }
}

/** Warm every business's bundle so the first click on the landing page is instant. */
export function usePrefetchBundles(industries: IndustryId[]) {
  const qc = useQueryClient();
  return () => {
    for (const i of industries) {
      void qc.prefetchQuery({ queryKey: bundleKey(i), queryFn: () => getJson<Bundle>(`/api/bundle/${i}`), staleTime: Infinity });
      void qc.prefetchQuery({ queryKey: campaignsKey(i), queryFn: () => getJson<Campaign[]>(`/api/campaigns/${i}`) });
    }
  };
}
