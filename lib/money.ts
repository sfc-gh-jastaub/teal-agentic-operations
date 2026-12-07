/** Demo formatting: Singapore dollars, people counts and Singapore dates. */

/** 4_000_000 → "S$4.0M", 1_050_000 → "S$1.05M", 185_000 → "S$185k", 950 → "S$950". */
export function money(n: number): string {
  const sign = n < 0 ? '−' : '';
  const a = Math.abs(n);
  if (a >= 1_000_000) {
    let s = (a / 1_000_000).toFixed(2);
    if (s.endsWith('0')) s = s.slice(0, -1);
    return `${sign}S$${s}M`;
  }
  if (a >= 1_000) return `${sign}S$${Math.round(a / 1_000)}k`;
  return `${sign}S$${Math.round(a)}`;
}

export function count(n: number): string {
  return Math.round(n).toLocaleString('en-SG');
}

/** Now, or 07:15 SGT on the day a static sample was captured (NEXT_PUBLIC_DEMO_DATE). */
function demoNow(): Date {
  const day = process.env.NEXT_PUBLIC_DEMO_DATE;
  return day ? new Date(`${day}T07:15:00+08:00`) : new Date();
}

export function demoDateLong(): string {
  return demoNow().toLocaleDateString('en-SG', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Singapore',
  });
}

export function demoDateShort(): string {
  return demoNow().toLocaleDateString('en-SG', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Singapore',
  });
}

/** Days after the demo's today → "7 Dec". */
export function dayFromToday(offset: number): string {
  const d = demoNow();
  d.setDate(d.getDate() + offset);
  return d.toLocaleDateString('en-SG', { day: 'numeric', month: 'short', timeZone: 'Asia/Singapore' });
}

/** "2026-11-21" → "21 Nov". */
export function dayMonth(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return d.toLocaleDateString('en-SG', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** Hour offset from 07:00 → "07:00", "Fri 03:00" for tomorrow. */
export function hourLabel(offset: number): string {
  const h = (((7 + offset) % 24) + 24) % 24;
  return `${String(h).padStart(2, '0')}:00`;
}
