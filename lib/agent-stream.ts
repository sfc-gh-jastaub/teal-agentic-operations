/**
 * Server-only: turns a Cortex Agents :run SSE stream into the small event stream the browser reads.
 *
 *   status   { message }                 agent planning / executing / reviewing
 *   tool     { name, input }             a tool call started
 *   result   { name, step?, sql?, ok }   a tool call finished; our tools return a `step` for the trace
 *   text     { delta }                   answer text as it is written
 *   final    { text }                    the whole answer
 *   error    { message }
 */

export type AgentEvent =
  | { type: 'run'; runId: string }
  | { type: 'status'; message: string }
  | { type: 'tool'; name: string; input: unknown }
  | { type: 'result'; name: string; ok: boolean; step?: { stage: string; title: string; detail: string }; sql?: string; seconds?: number }
  | { type: 'text'; delta: string }
  | { type: 'final'; text: string }
  | { type: 'error'; message: string }
  /** Static sample only (lib/sample.ts): a recording is being replayed; how long it took live, and from which question. */
  | { type: 'replay'; seconds: number; question?: string };

interface Parsed {
  event: string;
  data: Record<string, unknown>;
}

function parseChunk(chunk: string): Parsed | null {
  const event = /^event: ?(.*)$/m.exec(chunk)?.[1]?.trim();
  const dataLines = chunk
    .split('\n')
    .filter((l) => l.startsWith('data:'))
    .map((l) => l.slice(5).trimStart());
  if (!event || !dataLines.length) return null;
  try {
    return { event, data: JSON.parse(dataLines.join('\n')) as Record<string, unknown> };
  } catch {
    return { event, data: {} };
  }
}

type Step = { stage: string; title: string; detail: string };

/** Our tools return { ..., step }; the agent may wrap that VARIANT (as an object or a JSON string). Find it. */
function findStep(value: unknown, depth = 0): Step | undefined {
  if (depth > 5 || value == null) return undefined;
  if (typeof value === 'string') {
    const t = value.trim();
    if (!t.startsWith('{') && !t.startsWith('[')) return undefined;
    try {
      return findStep(JSON.parse(t), depth + 1);
    } catch {
      return undefined;
    }
  }
  if (typeof value !== 'object') return undefined;
  const o = value as Record<string, unknown>;
  const s = o.step as Step | undefined;
  if (s && typeof s === 'object' && typeof s.title === 'string') return s;
  for (const v of Object.values(o)) {
    const found = findStep(v, depth + 1);
    if (found) return found;
  }
  return undefined;
}

function toEvent({ event, data }: Parsed): AgentEvent | null {
  switch (event) {
    case 'response.status':
      return { type: 'status', message: String(data.message ?? '') };
    case 'response.tool_use':
      return { type: 'tool', name: String(data.name ?? ''), input: data.input };
    case 'response.tool_result': {
      const content = (data.content as { json?: Record<string, unknown>; text?: string }[] | undefined) ?? [];
      const json = content[0]?.json ?? {};
      const text = JSON.stringify(content);
      return {
        type: 'result',
        name: String(data.name ?? ''),
        ok: data.status !== 'error' && !/\\?"error\\?"\s*:/.test(text),
        step: findStep(content),
        sql: typeof json.sql === 'string' ? json.sql : undefined,
      };
    }
    case 'response.text.delta':
      return { type: 'text', delta: String(data.text ?? '') };
    case 'response': {
      const parts = (data.content as { type?: string; text?: string }[] | undefined) ?? [];
      const text = parts.filter((p) => p.type === 'text' && p.text).map((p) => p.text).at(-1) ?? '';
      return { type: 'final', text };
    }
    case 'error':
      return { type: 'error', message: String(data.message ?? 'The agent stopped with an error') };
    default:
      return null;
  }
}

/** Read the agent's SSE body and call `emit` for each event we care about. Resolves with the final text. */
export async function pumpAgentStream(body: ReadableStream<Uint8Array>, emit: (e: AgentEvent) => void): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalText = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
    let cut: number;
    while ((cut = buffer.indexOf('\n\n')) >= 0) {
      const chunk = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      const parsed = parseChunk(chunk);
      const ev = parsed && toEvent(parsed);
      if (!ev) continue;
      if (ev.type === 'final') finalText = ev.text;
      emit(ev);
    }
  }
  return finalText;
}

/** A text/event-stream Response whose producer writes AgentEvents. */
export function sseResponse(producer: (emit: (e: AgentEvent) => void) => Promise<void>): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (e: AgentEvent) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
      try {
        await producer(emit);
      } catch (e) {
        console.error(new Date().toISOString(), '[agent-stream]', e);
        emit({ type: 'error', message: 'The agent did not finish. Check the server log.' });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' },
  });
}

export const RUN_ID = /^RUN-(INS|AUT|ENE)-(HAZE|FLOOD)-\d{6}-\d{6}-\d{3}$/;
