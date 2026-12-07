'use client';

/**
 * A drafted message as the recipient would see it. Emails and operations notices get a branded email
 * layout (brand bar, scenario alert, action cards, a button for each [Link] in the draft, signature);
 * SMS and push get a phone notification. The words are Cortex's draft; this only lays them out.
 */
import { TealMark } from '@/components/ui-bits';
import type { Recipient, Scenario } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Check, CloudRain, Square, Wind } from 'lucide-react';

const PHONE = new Set(['SMS', 'Push']);
/** Channels sent to our own site and station managers rather than customers. */
const INTERNAL = new Set(['Task list', 'Store plan', 'Delivery plan', 'Site checklist']);

type Block = { kind: 'p'; text: string } | { kind: 'actions'; items: string[] };

interface Parsed {
  blocks: Block[];
  ctas: string[];
  closing?: string;
  signer?: string;
}

const TOKEN = /\[([^\]]{2,40})\]/g;
const CLOSING = /^((warm|kind|best)\s+)?(regards|wishes|thanks|thank you|cheers|sincerely)[,.!]?$|^(stay safe|take care)\b[^[]{0,24}$/i;

/** The button a draft gets when Cortex didn't write a [Link] into it. */
function fallbackCta(channel: string, body: string): string {
  if (/reply yes/i.test(body)) return 'Reply YES';
  if (channel === 'Task list' || channel === 'Site checklist') return 'Open checklist';
  if (channel === 'Store plan' || channel === 'Delivery plan') return 'Confirm receipt';
  return 'Open the Teal app';
}

/** Split a draft into paragraphs, runs of "- " action lines, its [Link] buttons and the sign-off. */
function parse(body: string, sender: string, channel: string): Parsed {
  const lines = body.split('\n').map((l) => l.trim()).filter(Boolean);
  let signer: string | undefined;
  let closing: string | undefined;
  const last = lines.at(-1);
  if (last && last.length <= 40 && /^teal\b/i.test(last)) {
    signer = lines.pop();
    const prev = lines.at(-1);
    if (prev && CLOSING.test(prev)) closing = lines.pop();
  }
  const ctas: string[] = [];
  const blocks: Block[] = [];
  for (const raw of lines) {
    for (const m of raw.matchAll(TOKEN)) if (!ctas.includes(m[1])) ctas.push(m[1]);
    if (raw.startsWith('- ')) {
      // "Discounted cabin filter: [Book a slot]" → the button carries the link, the card keeps the offer.
      const text = raw.slice(2).replace(/\s*[:—–-]\s*\[[^\]]+\]\s*$/, '').replace(TOKEN, '$1');
      const prev = blocks.at(-1);
      if (prev?.kind === 'actions') prev.items.push(text);
      else blocks.push({ kind: 'actions', items: [text] });
    } else {
      blocks.push({ kind: 'p', text: raw });
    }
  }
  return { blocks, ctas: ctas.length ? ctas : [fallbackCta(channel, body)], closing, signer: signer ?? sender };
}

/** Paragraph text with any [Link] shown as a link. */
function Inline({ text }: { text: string }) {
  const parts = text.split(TOKEN);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <span key={i} className="font-semibold text-[#0b6fa4] underline underline-offset-2">
            {p}
          </span>
        ) : (
          p
        ),
      )}
    </>
  );
}

export function MessageCanvas({
  scenario,
  recipient,
  subject,
  body,
}: {
  scenario: Scenario;
  recipient: Recipient;
  subject: string;
  body: string;
}) {
  const parsed = parse(body, scenario.sender, recipient.channel);
  return PHONE.has(recipient.channel) ? (
    <PhoneView scenario={scenario} recipient={recipient} subject={subject} parsed={parsed} />
  ) : (
    <EmailView scenario={scenario} recipient={recipient} subject={subject} parsed={parsed} />
  );
}

function Alert({ scenario }: { scenario: Scenario }) {
  const haze = scenario.scenarioId === 'haze';
  const Icon = haze ? Wind : CloudRain;
  return (
    <div
      className={cn(
        'flex items-start gap-2.5 border-b px-6 py-2.5 text-[12.5px] leading-snug',
        haze ? 'border-[#fde3b0] bg-[#fff7e8] text-[#8a4b0a]' : 'border-[#cfe6f4] bg-[#ecf6fc] text-[#0b4f78]',
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <span>
        <b className="font-semibold">{haze ? 'Haze advisory' : 'Flash-flood warning'}</b> · {scenario.triggerText}
      </span>
    </div>
  );
}

function EmailView({ scenario, recipient, subject, parsed }: { scenario: Scenario; recipient: Recipient; subject: string; parsed: Parsed }) {
  const internal = INTERNAL.has(recipient.channel);
  const ActionIcon = internal ? Square : Check;
  return (
    <div>
      {/* Inbox chrome */}
      <div className="border-b bg-card px-5 pb-3 pt-4">
        <div className="font-display text-[18px] font-semibold leading-snug">{subject}</div>
        <div className="mt-2.5 flex items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#2dd4bf] to-[#0b4a55]">
            <TealMark className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1 text-[12.5px] leading-tight">
            <div className="truncate">
              <span className="font-semibold text-foreground">{scenario.sender}</span>
              <span className="text-muted-foreground"> · {internal ? 'Operations' : 'Customer care'}</span>
            </div>
            <div className="truncate text-muted-foreground">
              to {recipient.displayName} · <span className="font-mono">{recipient.maskedId}</span>
            </div>
          </div>
          <span className="shrink-0 rounded-full bg-secondary px-2.5 py-0.5 text-[11.5px] font-semibold text-muted-foreground">{recipient.channel}</span>
        </div>
      </div>

      {/* The email itself stays light, as it would in most mail apps. */}
      <div className="bg-[#e9eff1] px-4 py-5 dark:bg-[#0e2226]">
        <div className="mx-auto max-w-[560px] overflow-hidden rounded-xl bg-white text-[#1d2b31] shadow-[0_1px_3px_rgba(3,22,26,0.08),0_12px_32px_-18px_rgba(3,22,26,0.35)]">
          <div className="flex items-center gap-3 bg-gradient-to-r from-[#052a30] via-[#0a3a42] to-[#0b5d63] px-6 py-4">
            <TealMark className="h-8 w-8 shrink-0" />
            <div className="min-w-0">
              <div className="truncate font-display text-[18px] font-bold leading-tight text-white">{scenario.sender}</div>
              <div className="text-[11.5px] text-[#9cc3c2]">{internal ? 'Operations notice · Singapore' : 'Singapore'}</div>
            </div>
          </div>
          <Alert scenario={scenario} />

          <div className="space-y-3 px-6 py-5 text-[14px] leading-relaxed">
            {parsed.blocks.map((b, i) =>
              b.kind === 'p' ? (
                <p key={i}>
                  <Inline text={b.text} />
                </p>
              ) : (
                <ul key={i} className="space-y-1.5">
                  {b.items.map((t) => (
                    <li key={t} className="flex items-start gap-3 rounded-lg border border-[#e3ecee] bg-[#f5f9f9] px-3.5 py-2.5 text-[13.5px] leading-snug">
                      <span
                        className={cn(
                          'mt-0.5 grid h-5 w-5 shrink-0 place-items-center',
                          internal ? 'text-[#0b7a75]' : 'rounded-full bg-[#0b7a75] text-white',
                        )}
                      >
                        <ActionIcon className={internal ? 'h-[18px] w-[18px]' : 'h-3 w-3'} strokeWidth={internal ? 2 : 3.5} />
                      </span>
                      <span>{t}</span>
                    </li>
                  ))}
                </ul>
              ),
            )}

            {parsed.ctas.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {parsed.ctas.map((c, i) => (
                  <span
                    key={c}
                    className={cn(
                      'inline-flex items-center rounded-lg px-5 py-2.5 text-[14px] font-semibold',
                      i === 0 ? 'bg-[#ea580c] text-white shadow-[0_6px_16px_-8px_rgba(234,88,12,0.9)]' : 'border border-[#cbd8dc] text-[#1d2b31]',
                    )}
                  >
                    {c}
                  </span>
                ))}
              </div>
            )}

            <div className="pt-1 text-[14px] leading-snug">
              {parsed.closing && <div>{parsed.closing}</div>}
              <div className="font-semibold">{parsed.signer}</div>
              <div className="text-[12.5px] text-[#5d717a]">{internal ? `Teal Enterprises · ${scenario.campaignName}` : 'Teal Enterprises, Singapore'}</div>
            </div>
          </div>

          <div className="border-t border-[#e3ecee] bg-[#f4f7f8] px-6 py-3 text-[11px] leading-snug text-[#6b7f87]">
            {internal ? 'Internal operations notice. ' : `Sent to ${recipient.maskedId} · Manage preferences. `}
            Teal Enterprises is fictional and appears here only for a Snowflake demo.
          </div>
        </div>
      </div>
    </div>
  );
}

function PhoneView({ scenario, recipient, subject, parsed }: { scenario: Scenario; recipient: Recipient; subject: string; parsed: Parsed }) {
  const text = parsed.blocks.flatMap((b) => (b.kind === 'p' ? [b.text] : b.items.map((t) => `• ${t}`)));
  const push = recipient.channel === 'Push';
  // Texts to our own site and station managers are operational, so they carry no opt-out line.
  const staff = /manager/i.test(recipient.roleLabel);
  return (
    <div className="flex flex-col items-center gap-3 bg-[#e9eff1] px-4 py-6 dark:bg-[#0e2226]">
      <div className="w-full max-w-[300px] rounded-[34px] border-[7px] border-[#0b1d21] bg-gradient-to-b from-[#0a3a42] via-[#0f4b54] to-[#14b8a6] p-3 shadow-[0_24px_48px_-24px_rgba(3,22,26,0.7)]">
        <div className="mx-auto mb-3 h-[18px] w-24 rounded-full bg-[#0b1d21]" />
        <div className="mb-4 text-center font-display text-[40px] font-semibold leading-none text-white">07:15</div>
        {push ? (
          <div className="rounded-2xl bg-white/90 p-3 text-[#1d2b31] shadow-lg backdrop-blur">
            <div className="flex items-center gap-2 text-[11px] text-[#5d717a]">
              <TealMark className="h-4 w-4" />
              <span className="font-semibold uppercase tracking-wide">{scenario.sender}</span>
              <span className="ml-auto">now</span>
            </div>
            <div className="mt-1.5 text-[13px] font-semibold leading-snug">{subject}</div>
            <div className="mt-1 space-y-1 text-[12.5px] leading-snug">
              {text.map((t, i) => (
                <p key={i}>
                  <Inline text={t} />
                </p>
              ))}
            </div>
            {parsed.ctas[0] && <div className="mt-2 rounded-lg bg-[#ea580c] py-1.5 text-center text-[12.5px] font-semibold text-white">{parsed.ctas[0]}</div>}
          </div>
        ) : (
          <div className="rounded-2xl bg-white/95 p-3 shadow-lg">
            <div className="mb-2 text-center text-[11px] font-semibold text-[#5d717a]">{scenario.sender} · Text message</div>
            <div className="rounded-2xl rounded-bl-md bg-[#eef3f4] px-3 py-2 text-[12.5px] leading-snug text-[#1d2b31]">
              {text.map((t, i) => (
                <p key={i} className={i ? 'mt-1' : undefined}>
                  <Inline text={t} />
                </p>
              ))}
              {parsed.closing && <p className="mt-1">{parsed.closing}</p>}
              {parsed.signer && <p className="mt-1 font-semibold">{parsed.signer}</p>}
            </div>
            {!staff && <div className="mt-2 text-right text-[10.5px] text-[#8aa0a8]">Reply STOP to opt out</div>}
          </div>
        )}
        <div className="mx-auto mt-5 h-1 w-24 rounded-full bg-white/60" />
      </div>
      <div className="text-center text-[12px] text-muted-foreground">
        {push ? 'Push alert on the Teal app' : 'SMS'} to <span className="font-semibold text-foreground">{recipient.displayName}</span> ·{' '}
        <span className="font-mono">{recipient.maskedId}</span>
      </div>
    </div>
  );
}
