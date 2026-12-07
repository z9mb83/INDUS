'use client';

import type { Ref } from 'react';
import type { Tower, UnitPlan } from '@/lib/project/types';
import { unitKeyFor } from '@/lib/project/units';
import PlanView from '../PlanView';
import { FLAT_FILL, FLAT_STROKE } from './SitePlanView';

const INK = '#1a1f2e';
/** Box (x, y, w, h) to SVG rect attributes. */
const R = (b: { x: number; y: number; w: number; h: number }) => ({ x: b.x, y: b.y, width: b.w, height: b.h });
const bhkOf = (f: { label: string; typeId: string }) => (f.typeId === 'suite' ? 5 : Math.min(6, Number(f.label.match(/\d/)?.[0] ?? 5)));

export type PlateLevel = 'typical' | 'lower' | 'upper';

/**
 * One floor of a tower around its lift and stair core: the typical floor, or the
 * lower or upper level of the duplex suites. With unit plans, each flat shows its
 * rooms and furniture; without, a labelled block.
 */
export default function FloorPlateView({
  tower,
  level = 'typical',
  units,
  onOpenUnit,
  ref,
}: {
  tower: Tower;
  level?: PlateLevel;
  units?: Map<string, UnitPlan>;
  onOpenUnit?: (key: string) => void;
  ref?: Ref<SVGSVGElement>;
}) {
  const p = level === 'typical' || !tower.suites ? tower.plate : tower.suites[level];
  const suiteFlats = p.flats.filter((f) => f.typeId === 'suite');
  const keyOf = (f: (typeof p.flats)[number]) => (f.typeId === 'suite' ? unitKeyFor(f, tower.suites?.entries[suiteFlats.indexOf(f)]) : unitKeyFor(f));
  const pad = Math.max(6, p.length * 0.12);
  const fs = Math.max(0.8, Math.min(1.4, p.length / 45));
  const c = p.core.box;
  const liftW = Math.min(2.4, c.w / 2 - 0.3);
  const stairH = c.h * 0.45;
  return (
    <svg ref={ref} viewBox={`${-pad} ${-pad} ${p.length + 2 * pad} ${p.depth + 2 * pad}`} className="h-full w-full" style={{ fontFamily: 'var(--font-sans)' }}>
      <defs>
        <pattern id="plate-hatch" width={0.8} height={0.8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1={0} y1={0} x2={0} y2={0.8} stroke="#b9b4a8" strokeWidth={0.12} />
        </pattern>
      </defs>
      <rect x={0} y={0} width={p.length} height={p.depth} fill="#fff" />

      {p.flats.map((f, i) => {
        const b = bhkOf(f);
        const cx = f.box.x + f.box.w / 2;
        const cy = f.box.y + f.box.h / 2;
        const key = keyOf(f);
        const u = units?.get(key);
        if (u) {
          // The flat's own plan, with a small tag on the corridor side.
          const tagY = f.box.y === 0 ? f.box.y + f.box.h - fs * 1.3 : f.box.y + 0.25;
          return (
            <g key={i} onClick={() => onOpenUnit?.(key)} style={onOpenUnit ? { cursor: 'pointer' } : undefined}>
              <PlanView layout={u.plan} floor={level === 'upper' ? 1 : 0} embed={f.box} roadLabel="CORRIDOR" />
              <rect {...R(f.box)} fill="none" stroke={FLAT_STROKE[b]} strokeWidth={0.18} />
              <rect x={cx - fs * 3.2} y={tagY} width={fs * 6.4} height={fs * 1.05} rx={0.2} fill="#fff" opacity={0.9} stroke={FLAT_STROKE[b]} strokeWidth={0.06} />
              <text x={cx} y={tagY + fs * 0.55} textAnchor="middle" dominantBaseline="middle" fontSize={fs * 0.55} fontWeight={700} fill={INK}>
                {f.label} · {f.carpet.toLocaleString('en-IN')} sq ft
              </text>
            </g>
          );
        }
        return (
          <g key={i}>
            <rect {...R(f.box)} fill={FLAT_FILL[b]} stroke={FLAT_STROKE[b]} strokeWidth={0.12} />
            <text x={cx} y={cy - fs * 0.4} textAnchor="middle" dominantBaseline="middle" fontSize={fs} fontWeight={700} fill={INK}>
              {f.label}
            </text>
            <text x={cx} y={cy + fs * 0.9} textAnchor="middle" dominantBaseline="middle" fontSize={fs * 0.72} fill="#4a5160">
              {f.carpet.toLocaleString('en-IN')} sq ft
            </text>
            {/* Entrance door from the corridor */}
            <rect x={cx - 0.5} y={f.box.y === 0 ? f.box.y + f.box.h - 0.15 : f.box.y - 0.05} width={1} height={0.2} fill="#fff" stroke={INK} strokeWidth={0.06} />
          </g>
        );
      })}

      <rect {...R(p.corridor)} fill="#f4f2ec" />
      <text x={p.corridor.x + 1} y={p.corridor.y + p.corridor.h / 2} dominantBaseline="middle" fontSize={fs * 0.6} fill="#8a8f99" letterSpacing={0.2}>
        CORRIDOR
      </text>
      {p.services.map((b, i) => (
        <rect key={i} {...R(b)} fill="url(#plate-hatch)" stroke="#bdb8ab" strokeWidth={0.08} />
      ))}

      {/* Core: lifts on one side, stairs on the other */}
      <rect {...R(c)} fill="#e3e0d8" stroke={INK} strokeWidth={0.15} />
      {Array.from({ length: p.core.lifts }, (_, i) => {
        const perRow = Math.max(1, Math.floor((c.w - 0.4) / (liftW + 0.2)));
        const x = c.x + 0.3 + (i % perRow) * (liftW + 0.2);
        const y = c.y + c.h - 0.3 - liftW - Math.floor(i / perRow) * (liftW + 0.2);
        return (
          <g key={i}>
            <rect x={x} y={y} width={liftW} height={liftW} fill="#fff" stroke={INK} strokeWidth={0.08} />
            <line x1={x} y1={y} x2={x + liftW} y2={y + liftW} stroke={INK} strokeWidth={0.05} />
            <line x1={x + liftW} y1={y} x2={x} y2={y + liftW} stroke={INK} strokeWidth={0.05} />
          </g>
        );
      })}
      {Array.from({ length: p.core.stairs }, (_, i) => {
        const w = (c.w - 0.6) / p.core.stairs - 0.2;
        const x = c.x + 0.3 + i * (w + 0.2);
        return (
          <g key={`s${i}`}>
            <rect x={x} y={c.y + 0.3} width={w} height={stairH} fill="#fff" stroke={INK} strokeWidth={0.08} />
            {Array.from({ length: 7 }, (_, k) => (
              <line key={k} x1={x} y1={c.y + 0.3 + ((k + 1) * stairH) / 8} x2={x + w} y2={c.y + 0.3 + ((k + 1) * stairH) / 8} stroke={INK} strokeWidth={0.04} />
            ))}
          </g>
        );
      })}
      <text x={c.x + c.w / 2} y={c.y + stairH + 1.2} textAnchor="middle" fontSize={fs * 0.6} fill={INK} fontWeight={600}>
        CORE
      </text>

      <rect x={0} y={0} width={p.length} height={p.depth} fill="none" stroke={INK} strokeWidth={0.3} />

      {/* Overall dimensions */}
      <g stroke="#6b7280" strokeWidth={0.06} fontSize={fs * 0.7} fill="#4a5160" style={{ fontFamily: 'var(--font-mono)' }}>
        <line x1={0} y1={-pad / 2} x2={p.length} y2={-pad / 2} />
        <line x1={0} y1={-pad / 2 - 0.5} x2={0} y2={-pad / 2 + 0.5} />
        <line x1={p.length} y1={-pad / 2 - 0.5} x2={p.length} y2={-pad / 2 + 0.5} />
        <text x={p.length / 2} y={-pad / 2 - 0.6} textAnchor="middle" stroke="none">
          {p.length.toFixed(1)} m
        </text>
        <line x1={-pad / 2} y1={0} x2={-pad / 2} y2={p.depth} />
        <text x={-pad / 2 - 0.6} y={p.depth / 2} textAnchor="middle" stroke="none" transform={`rotate(-90 ${-pad / 2 - 0.6} ${p.depth / 2})`}>
          {p.depth.toFixed(1)} m
        </text>
      </g>
      <text x={p.length / 2} y={p.depth + pad * 0.55} textAnchor="middle" fontSize={fs * 0.75} fill="#4a5160">
        {tower.label} · {level === 'typical' ? 'typical floor' : `suite floor, ${level} level`} · {p.flats.length} homes · {p.core.lifts} lifts, {p.core.stairs} stair{p.core.stairs > 1 ? 's' : ''} · efficiency {Math.round(p.efficiency * 100)}%
      </text>
    </svg>
  );
}
