'use client';

import { useAccent } from '../mode/ModeToggle';

import type { Ref } from 'react';
import { floorsLabel, towerHomes } from '@/lib/project/massing';
import type { Box, Plate, ProjectLayout, Tower, UnitPlan } from '@/lib/project/types';
import { siteBalconies } from '@/lib/project/units';

/** Flat colours by bedrooms, shared with the floor plate view and the report. */
export const FLAT_FILL = ['#e4ebf2', '#e4ebf2', '#e5ebe1', '#f3e7d4', '#eedfe8', '#e8e3d3', '#e8e3d3'];
export const FLAT_STROKE = ['#6f8aa3', '#6f8aa3', '#6f8a74', '#b48a4e', '#a5708f', '#8f8566', '#8f8566'];

const INK = '#1a1f2e';
/** Box (x, y, w, h) to SVG rect attributes. */
const R = (b: { x: number; y: number; w: number; h: number }) => ({ x: b.x, y: b.y, width: b.w, height: b.h });

/** Keys the build replay reveals one by one. */
export function siteKeys(l: ProjectLayout): string[] {
  return [
    'fire',
    'drop',
    ...(l.shops ? ['shops'] : []),
    ...l.towers.map((t) => `t:${t.id}`),
    ...(l.surfaceParking.length ? ['parking'] : []),
    ...(l.basement ? ['basement'] : []),
    ...(l.clubhouse ? ['club'] : []),
    'park',
    ...(l.pool ? ['pool'] : []),
    ...(l.play ? ['play'] : []),
    'trees',
  ];
}

function trees(park: Box, seed: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  const step = 9;
  for (let x = park.x + 4; x < park.x + park.w - 3; x += step)
    for (const y of [park.y + 3.5, park.y + park.h - 3.5]) out.push([x + ((seed * 7 + x) % 3), y, 2 + ((x * 13 + seed) % 3) * 0.4]);
  for (let y = park.y + 4 + step; y < park.y + park.h - 4 - step / 2; y += step)
    for (const x of [park.x + 3.5, park.x + park.w - 3.5]) out.push([x, y + ((seed + y) % 3), 2 + ((y * 7) % 3) * 0.4]);
  return out;
}

/** The typical floor drawn inside a tower footprint, turned to match the tower. */
function PlateInside({ t }: { t: Tower }) {
  const p: Plate = t.plate;
  const tf = t.rotated ? `translate(${t.box.x + t.box.w} ${t.box.y}) rotate(90)` : `translate(${t.box.x} ${t.box.y})`;
  return (
    <g transform={tf}>
      {p.flats.map((f, i) => {
        const bhk = Math.min(6, Number(f.label.match(/\d/)?.[0] ?? 5));
        return <rect key={i} x={f.box.x} y={f.box.y} width={f.box.w} height={f.box.h} fill={FLAT_FILL[bhk]} stroke={FLAT_STROKE[bhk]} strokeWidth={0.15} />;
      })}
      <rect x={p.core.box.x} y={p.core.box.y} width={p.core.box.w} height={p.core.box.h} fill="#cfcbc1" stroke={INK} strokeWidth={0.15} />
      <rect x={p.corridor.x} y={p.corridor.y} width={p.corridor.w} height={p.corridor.h} fill="#f4f2ec" />
    </g>
  );
}

export default function SitePlanView({
  layout: l,
  placed,
  selected,
  onSelect,
  units,
  ref,
}: {
  layout: ProjectLayout;
  placed?: Set<string>;
  selected?: string | null;
  onSelect?: (towerId: string | null) => void;
  units?: Map<string, UnitPlan>; // flat plans, for the balconies
  ref?: Ref<SVGSVGElement>;
}) {
  const ACCENT = useAccent();
  const { W, D } = l.land;
  const show = (k: string) => !placed || placed.has(k);
  const pad = Math.max(14, Math.min(26, Math.max(W, D) * 0.08));
  const fs = Math.max(2, Math.min(6, Math.max(W, D) / 45)); // text size in metres
  const roadBand = (side: string, width: number): Box => {
    const w = Math.min(width, pad - 3);
    if (side === 'N') return { x: -pad, y: -w - 1.5, w: W + 2 * pad, h: w };
    if (side === 'S') return { x: -pad, y: D + 1.5, w: W + 2 * pad, h: w };
    if (side === 'W') return { x: -w - 1.5, y: -pad, w, h: D + 2 * pad };
    return { x: W + 1.5, y: -pad, w, h: D + 2 * pad };
  };
  const s = l.setback;

  return (
    <svg ref={ref} viewBox={`${-pad} ${-pad} ${W + 2 * pad} ${D + 2 * pad}`} className="h-full w-full" onClick={() => onSelect?.(null)} style={{ fontFamily: 'var(--font-sans)' }}>
      <defs>
        <pattern id="site-hatch" width={2} height={2} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1={0} y1={0} x2={0} y2={2} stroke="#c9c4b8" strokeWidth={0.3} />
        </pattern>
      </defs>

      {/* Roads */}
      {l.roads.map((r, i) => {
        const b = roadBand(r.side, r.width);
        const vertical = r.side === 'E' || r.side === 'W';
        const cx = b.x + b.w / 2;
        const cy = b.y + b.h / 2;
        return (
          <g key={i}>
            <rect {...R(b)} fill="#dedbd4" />
            <line x1={vertical ? cx : b.x} y1={vertical ? b.y : cy} x2={vertical ? cx : b.x + b.w} y2={vertical ? b.y + b.h : cy} stroke="#fff" strokeWidth={0.35} strokeDasharray="3 3" />
            <text x={cx} y={cy - (vertical ? 0 : 0.9)} textAnchor="middle" dominantBaseline="middle" fontSize={fs * 0.8} letterSpacing={0.5} fill="#7a7568" fontWeight={600} transform={vertical ? `rotate(-90 ${cx} ${cy})` : undefined}>
              {r.width} M ROAD
            </text>
          </g>
        );
      })}

      {/* Land and setback line */}
      <rect x={0} y={0} width={W} height={D} fill="#fbfaf6" stroke={INK} strokeWidth={0.35} strokeDasharray="3 1 0.6 1" />
      <rect x={s} y={s} width={W - 2 * s} height={D - 2 * s} fill="none" stroke="#9a9fa8" strokeWidth={0.2} strokeDasharray="1.2 0.8" />
      <text x={s + 1} y={s - 0.8} fontSize={fs * 0.62} fill="#8a8f99">
        SETBACK {s} M
      </text>

      {/* Basement outline (below ground) */}
      {l.basement && show('basement') && (
        <g className="fade-in">
          <rect {...R(l.basement.box)} fill="none" stroke="#3d5f7a" strokeWidth={0.25} strokeDasharray="2 1" />
          <text x={l.basement.box.x + 1.2} y={l.basement.box.y + l.basement.box.h - 1.2} fontSize={fs * 0.62} fill="#3d5f7a">
            BASEMENT PARKING · {l.basement.levels} LEVEL{l.basement.levels > 1 ? 'S' : ''} · {l.areas.ecsBasement} CARS
          </text>
        </g>
      )}

      {/* Fire road loop */}
      {show('fire') &&
        l.fireRoad.map((b, i) => <rect key={i} {...R(b)} fill="#e2ddd2" stroke="#cfc9bb" strokeWidth={0.12} className="fade-in" />)}
      {show('fire') && (
        <text x={l.fireRoad[0].x + 2} y={l.fireRoad[0].y + l.fireRoad[0].h / 2} dominantBaseline="middle" fontSize={fs * 0.55} fill="#8a8578" className="fade-in">
          6 M FIRE TENDER ROAD
        </text>
      )}

      {/* Entry: drop-off and gate */}
      {l.dropOff && show('drop') && (
        <g className="fade-in">
          <rect {...R(l.dropOff)} fill="url(#site-hatch)" stroke="#bdb8ab" strokeWidth={0.15} />
          <text x={l.dropOff.x + l.dropOff.w / 2} y={l.dropOff.y + l.dropOff.h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={fs * 0.6} fill="#6b7280">
            ENTRY
          </text>
        </g>
      )}
      {show('drop') && <circle cx={l.gate.x} cy={l.gate.y} r={fs * 0.6} fill={ACCENT} stroke="#fff" strokeWidth={0.3} />}

      {/* Surface parking */}
      {show('parking') &&
        l.surfaceParking.map((p, i) => {
          const b = p.box;
          const horiz = b.w >= b.h;
          const n = Math.floor((horiz ? b.w : b.h) / 2.5);
          return (
            <g key={i} className="fade-in">
              <rect {...R(b)} fill="#eeece6" stroke="#bdb8ab" strokeWidth={0.15} />
              {Array.from({ length: n + 1 }, (_, k) =>
                horiz ? (
                  <g key={k}>
                    <line x1={b.x + k * 2.5} y1={b.y} x2={b.x + k * 2.5} y2={b.y + 5} stroke="#a9a496" strokeWidth={0.12} />
                    <line x1={b.x + k * 2.5} y1={b.y + b.h - 5} x2={b.x + k * 2.5} y2={b.y + b.h} stroke="#a9a496" strokeWidth={0.12} />
                  </g>
                ) : (
                  <g key={k}>
                    <line x1={b.x} y1={b.y + k * 2.5} x2={b.x + 5} y2={b.y + k * 2.5} stroke="#a9a496" strokeWidth={0.12} />
                    <line x1={b.x + b.w - 5} y1={b.y + k * 2.5} x2={b.x + b.w} y2={b.y + k * 2.5} stroke="#a9a496" strokeWidth={0.12} />
                  </g>
                ),
              )}
              <text x={b.x + b.w / 2} y={b.y + b.h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={fs * 0.55} fill="#6b7280">
                {p.spaces} CARS
              </text>
            </g>
          );
        })}

      {/* Shopping block, its customer parking and gate */}
      {l.shops && show('shops') && (
        <g
          className="fade-in cursor-pointer"
          onClick={(e) => {
            e.stopPropagation();
            onSelect?.('shops');
          }}
        >
          {(() => {
            const sh = l.shops!;
            const b = sh.parking.box;
            const horiz = b.w >= b.h;
            const n = Math.floor((horiz ? b.w : b.h) / 2.5);
            const k = sh.box;
            const lf = Math.min(fs, Math.min(k.w, k.h) / 3.2);
            return (
              <>
                <rect {...R(b)} fill="#eeece6" stroke="#bdb8ab" strokeWidth={0.15} />
                {Array.from({ length: n + 1 }, (_, i) =>
                  horiz ? (
                    <line key={i} x1={b.x + i * 2.5} y1={sh.gate.y < b.y + b.h / 2 ? b.y + b.h - 5 : b.y} x2={b.x + i * 2.5} y2={sh.gate.y < b.y + b.h / 2 ? b.y + b.h : b.y + 5} stroke="#a9a496" strokeWidth={0.12} />
                  ) : (
                    <line key={i} x1={sh.gate.x < b.x + b.w / 2 ? b.x + b.w - 5 : b.x} y1={b.y + i * 2.5} x2={sh.gate.x < b.x + b.w / 2 ? b.x + b.w : b.x + 5} y2={b.y + i * 2.5} stroke="#a9a496" strokeWidth={0.12} />
                  ),
                )}
                <rect x={k.x + 0.6} y={k.y + 0.6} width={k.w} height={k.h} fill={INK} opacity={0.08} />
                <rect {...R(k)} fill="#f4ebf1" />
                {sh.groundWorld.map((u, i) => (
                  <rect key={i} {...R(u)} fill={sh.ground[i]?.anchor ? '#e7d3df' : '#f1e3ec'} stroke="#a5708f" strokeWidth={0.12} />
                ))}
                {sh.coreWorld && <rect {...R(sh.coreWorld)} fill="#cfcbc1" stroke={INK} strokeWidth={0.15} />}
                <rect {...R(k)} fill="none" stroke={selected === 'shops' ? ACCENT : INK} strokeWidth={selected === 'shops' ? 0.8 : 0.45} />
                <rect x={k.x + k.w / 2 - lf * 4.6} y={k.y + k.h / 2 - lf * 1.2} width={lf * 9.2} height={lf * 2.4} rx={0.6} fill="#fff" opacity={0.92} stroke="#d6d2c8" strokeWidth={0.12} />
                <text x={k.x + k.w / 2} y={k.y + k.h / 2 - lf * 0.32} textAnchor="middle" dominantBaseline="middle" fontSize={lf * 0.78} fill={INK} fontWeight={700}>
                  Shopping block
                </text>
                <text x={k.x + k.w / 2} y={k.y + k.h / 2 + lf * 0.6} textAnchor="middle" dominantBaseline="middle" fontSize={lf * 0.52} fill="#4a5160">
                  {floorsLabel(sh.floors, false)} · {sh.shops} shops
                </text>
                <text x={b.x + b.w / 2} y={b.y + b.h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={fs * 0.5} fill="#6b7280">
                  SHOPPERS · {sh.parking.spaces} CARS
                </text>
                <circle cx={sh.gate.x} cy={sh.gate.y} r={fs * 0.6} fill="#a5708f" stroke="#fff" strokeWidth={0.3} />
              </>
            );
          })()}
        </g>
      )}

      {/* Park, pool, play */}
      {show('park') &&
        l.park.map((p, i) => (
          <g key={i} className="fade-in">
            <rect {...R(p)} fill="#dfe9d6" stroke="#9fb89a" strokeWidth={0.2} rx={1} />
            <text x={p.x + p.w / 2} y={p.y + p.h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={fs * 0.75} fill="#4f7a5a" fontWeight={600} letterSpacing={0.4}>
              CENTRAL PARK
            </text>
            <text x={p.x + p.w / 2} y={p.y + p.h / 2 + fs} textAnchor="middle" dominantBaseline="middle" fontSize={fs * 0.55} fill="#4f7a5a">
              {Math.round(p.w * p.h * 10.7639).toLocaleString('en-IN')} sq ft
            </text>
          </g>
        ))}
      {show('trees') && l.park.flatMap((p, i) => trees(p, i).map(([x, y, r], k) => <circle key={`${i}-${k}`} cx={x} cy={y} r={r} fill="#b9d0ad" stroke="#7fa274" strokeWidth={0.15} className="fade-in" />))}
      {l.pool && show('pool') && (
        <g className="fade-in">
          <rect {...R(l.pool)} rx={1.2} fill="#bfdbe6" stroke="#5f93ab" strokeWidth={0.25} />
          <text x={l.pool.x + l.pool.w / 2} y={l.pool.y + l.pool.h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={fs * 0.6} fill="#3d6f87">
            POOL
          </text>
        </g>
      )}
      {l.play && show('play') && (
        <g className="fade-in">
          <rect {...R(l.play)} rx={1} fill="#f1e5cc" stroke="#c9a96b" strokeWidth={0.2} />
          <text x={l.play.x + l.play.w / 2} y={l.play.y + l.play.h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={fs * 0.55} fill="#8a6a2e">
            PLAY
          </text>
        </g>
      )}

      {/* Clubhouse */}
      {l.clubhouse && show('club') && (
        <g className="fade-in">
          <rect {...R(l.clubhouse)} fill="#ebe4d6" stroke={INK} strokeWidth={0.3} />
          <text x={l.clubhouse.x + l.clubhouse.w / 2} y={l.clubhouse.y + l.clubhouse.h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={fs * 0.62} fill={INK} fontWeight={600}>
            CLUBHOUSE
          </text>
        </g>
      )}

      {/* Towers */}
      {l.towers.map((t) => {
        const lf = Math.min(fs, Math.min(t.box.w, t.box.h) / 5);
        return show(`t:${t.id}`) ? (
          <g
            key={t.id}
            className="fade-in cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              onSelect?.(t.id);
            }}
          >
            <rect x={t.box.x + 0.8} y={t.box.y + 0.8} width={t.box.w} height={t.box.h} fill="#1a1f2e" opacity={0.08} />
            {siteBalconies(t, 'typical', units).map((b, i) => (
              <rect key={i} {...R(b)} fill="#d5e6e4" stroke="#4f7f80" strokeWidth={0.18} />
            ))}
            <PlateInside t={t} />
            <rect {...R(t.box)} fill="none" stroke={selected === t.id ? ACCENT : INK} strokeWidth={selected === t.id ? 0.8 : 0.45} />
            <g>
              <rect x={t.box.x + t.box.w / 2 - lf * 4.2} y={t.box.y + t.box.h / 2 - lf * 1.25} width={lf * 8.4} height={lf * 2.5} rx={0.6} fill="#fff" opacity={0.92} stroke="#d6d2c8" strokeWidth={0.12} />
              <text x={t.box.x + t.box.w / 2} y={t.box.y + t.box.h / 2 - lf * 0.35} textAnchor="middle" dominantBaseline="middle" fontSize={lf * 0.8} fill={INK} fontWeight={700}>
                {t.label}
              </text>
              <text x={t.box.x + t.box.w / 2} y={t.box.y + t.box.h / 2 + lf * 0.6} textAnchor="middle" dominantBaseline="middle" fontSize={lf * 0.55} fill="#4a5160">
                {floorsLabel(t.floors, l.stilt)} · {towerHomes(t)} homes
              </text>
            </g>
          </g>
        ) : null;
      })}

      {/* Dimensions, north arrow, scale */}
      <text x={W / 2} y={D + pad - 3} textAnchor="middle" fontSize={fs * 0.7} fill="#4a5160" style={{ fontFamily: 'var(--font-mono)' }}>
        {W} m ({Math.round(W * 3.281)} ft)
      </text>
      <text x={-pad + 3} y={D / 2} textAnchor="middle" fontSize={fs * 0.7} fill="#4a5160" transform={`rotate(-90 ${-pad + 3} ${D / 2})`} style={{ fontFamily: 'var(--font-mono)' }}>
        {D} m ({Math.round(D * 3.281)} ft)
      </text>
      <g transform={`translate(${W + pad - fs * 2.2} ${-pad + fs * 2.6})`}>
        <circle r={fs * 1.3} fill="#fff" stroke={INK} strokeWidth={0.2} />
        <path d={`M0 ${-fs * 1.05} L${fs * 0.45} ${fs * 0.6} L0 ${fs * 0.25} L${-fs * 0.45} ${fs * 0.6} Z`} fill={INK} />
        <text y={-fs * 1.6} textAnchor="middle" fontSize={fs * 0.6} fill={INK} fontWeight={700}>
          N
        </text>
      </g>
      <g transform={`translate(${W - 20} ${D + pad - 3})`}>
        <rect width={10} height={0.8} fill={INK} />
        <rect x={10} width={10} height={0.8} fill="#fff" stroke={INK} strokeWidth={0.12} />
        <text y={-0.8} fontSize={fs * 0.5} fill="#4a5160">
          0
        </text>
        <text x={20} y={-0.8} textAnchor="end" fontSize={fs * 0.5} fill="#4a5160">
          20 m
        </text>
      </g>
    </svg>
  );
}
