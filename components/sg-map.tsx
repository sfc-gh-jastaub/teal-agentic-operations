'use client';

/**
 * Singapore as a dot matrix: each dot is tinted by its region's forecast peak PSI, flood-warning
 * districts pulse, and the business's sites (or customer clusters) are pinned on top.
 * The outline is a stylised approximation for the demo, not survey data.
 */
import type { FloodWarning, PsiPoint, Site } from '@/lib/types';
import { useMemo } from 'react';

type LonLat = [number, number];

const MAIN: LonLat[] = [
  [103.607, 1.318], [103.618, 1.338], [103.64, 1.352], [103.665, 1.372], [103.68, 1.398], [103.7, 1.425],
  [103.722, 1.44], [103.748, 1.447], [103.77, 1.446], [103.79, 1.452], [103.808, 1.462], [103.828, 1.466],
  [103.845, 1.455], [103.862, 1.44], [103.878, 1.428], [103.897, 1.42], [103.915, 1.41], [103.935, 1.396],
  [103.955, 1.388], [103.978, 1.392], [104.0, 1.386], [104.022, 1.372], [104.03, 1.352], [104.012, 1.33],
  [103.985, 1.318], [103.955, 1.306], [103.925, 1.3], [103.9, 1.292], [103.878, 1.282], [103.862, 1.27],
  [103.842, 1.264], [103.822, 1.266], [103.8, 1.27], [103.78, 1.28], [103.76, 1.292], [103.74, 1.3],
  [103.715, 1.305], [103.69, 1.303], [103.66, 1.3], [103.635, 1.302], [103.615, 1.308],
];
const ISLANDS: LonLat[][] = [
  MAIN,
  [[103.935, 1.412], [103.965, 1.42], [103.99, 1.413], [103.985, 1.4], [103.955, 1.401], [103.935, 1.405]],
  [[103.665, 1.272], [103.69, 1.285], [103.72, 1.277], [103.715, 1.255], [103.69, 1.25], [103.668, 1.258]],
  [[103.81, 1.252], [103.83, 1.256], [103.845, 1.25], [103.83, 1.243], [103.812, 1.246]],
];

const LON0 = 103.595;
const LAT1 = 1.478;
const W = 640;
const K = W / 0.45; // px per degree, same on both axes
const H = Math.round((LAT1 - 1.232) * K);
const STEP = 0.0052;

const x = (lon: number) => (lon - LON0) * K;
const y = (lat: number) => (LAT1 - lat) * K;

function inside([px, py]: LonLat, poly: LonLat[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

export function regionOf(lon: number, lat: number): string {
  if (lon < 103.765) return 'West';
  if (lon > 103.895) return 'East';
  if (lat > 1.395) return 'North';
  if (lat < 1.3) return 'South';
  return 'Central';
}

export function psiBand(psi: number): { label: string; color: string; alpha: number } {
  if (psi > 150) return { label: 'Unhealthy, high', color: '#ea580c', alpha: 0.78 };
  if (psi > 100) return { label: 'Unhealthy', color: '#f59e0b', alpha: 0.7 };
  if (psi > 50) return { label: 'Moderate', color: 'var(--chart-1)', alpha: 0.42 };
  return { label: 'Good', color: 'var(--chart-1)', alpha: 0.25 };
}

const DOTS: LonLat[] = (() => {
  const out: LonLat[] = [];
  for (let lat = LAT1 - STEP / 2; lat > 1.232; lat -= STEP) {
    for (let lon = LON0 + STEP / 2; lon < LON0 + 0.45; lon += STEP) {
      if (ISLANDS.some((p) => inside([lon, lat], p))) out.push([lon, lat]);
    }
  }
  return out;
})();

export function SingaporeMap({
  psi,
  floods,
  sites,
  showPsi = true,
  className,
}: {
  psi: PsiPoint[];
  floods: FloodWarning[];
  sites: Site[];
  showPsi?: boolean;
  className?: string;
}) {
  const peak = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of psi) if (p.hourOffset >= 0) m.set(p.region, Math.max(m.get(p.region) ?? 0, p.psi));
    return m;
  }, [psi]);

  const maxWeight = Math.max(1, ...sites.map((s) => s.weight));

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} role="img" aria-label="Map of Singapore with forecast PSI, flood warnings and sites">
      <defs>
        <radialGradient id="flood-fill">
          <stop offset="0" stopColor="#29b5e8" stopOpacity="0.45" />
          <stop offset="1" stopColor="#29b5e8" stopOpacity="0.06" />
        </radialGradient>
      </defs>

      {DOTS.map(([lon, lat], i) => {
        const band = showPsi ? psiBand(peak.get(regionOf(lon, lat)) ?? 0) : psiBand(0);
        return (
          <circle key={i} cx={x(lon)} cy={y(lat)} r={2.35} fill={band.color} opacity={band.alpha} />
        );
      })}

      {floods.map((f) => (
        <g key={f.district} transform={`translate(${x(f.lon)} ${y(f.lat)})`}>
          <circle r={f.severity === 'high' ? 24 : 18} fill="url(#flood-fill)" stroke="#29b5e8" strokeOpacity="0.7" strokeWidth="1.2" />
          {f.severity === 'high' && (
            <circle r={12} fill="none" stroke="#29b5e8" strokeWidth="1.5" className="animate-pulse-ring" />
          )}
          <title>{`Flash-flood warning · ${f.district} · ${f.windowText}`}</title>
        </g>
      ))}

      {sites.map((s) => {
        const cx = x(s.lon);
        const cy = y(s.lat);
        if (s.kind === 'cluster') {
          const r = 4 + 9 * Math.sqrt(s.weight / maxWeight);
          return (
            <g key={s.siteId}>
              <circle cx={cx} cy={cy} r={r} fill="var(--ink-2)" fillOpacity="0.16" stroke="var(--ink-3)" strokeOpacity="0.55" strokeWidth="1" />
              <circle cx={cx} cy={cy} r={2} fill="var(--ink-3)" />
              <title>{`${s.name} · ${s.weight.toLocaleString('en-SG')} policyholders`}</title>
            </g>
          );
        }
        const ring = s.floodRisk ? '#0b6fa4' : s.hazeRisk === 'high' ? '#c2410c' : 'var(--primary)';
        const size = s.kind === 'yard' ? 6 : 4.6;
        return (
          <g key={s.siteId}>
            <rect
              x={cx - size}
              y={cy - size}
              width={size * 2}
              height={size * 2}
              rx={s.kind === 'station' ? size : 1.5}
              fill="var(--card)"
              stroke={ring}
              strokeWidth="2.2"
            />
            <title>{`${s.name}${s.floodRisk ? ' · in a flood-warning zone' : ''}${s.hazeRisk === 'high' ? ' · worst-hit haze area' : ''}`}</title>
          </g>
        );
      })}

      {floods
        .filter((f) => f.severity === 'high')
        .map((f) => (
          <text
            key={`l-${f.district}`}
            x={x(f.lon)}
            y={y(f.lat) - 30}
            textAnchor="middle"
            fontSize="17"
            fontWeight="700"
            fill="var(--ai)"
            style={{ paintOrder: 'stroke', stroke: 'var(--card)', strokeWidth: 4 }}
          >
            {f.district}
          </text>
        ))}
    </svg>
  );
}
