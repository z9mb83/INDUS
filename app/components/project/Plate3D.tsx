'use client';

import type { Ref } from 'react';
import type { Tower, UnitPlan } from '@/lib/project/types';
import { unitKeyFor } from '@/lib/project/units';
import { plotSize } from '@/lib/solver/geometry';
import { BlockShape, ease, fit, makeView, r2, sortBlocks, turnSide, useClock, type Block, type Rect } from '../iso/engine';
import { homeScene, type HomeScene } from '../iso/home';
import { FLAT_FILL, FLAT_STROKE } from './SitePlanView';
import type { PlateLevel } from './FloorPlateView';

/**
 * One floor of a tower, cut away in 3D: the lift and stair core, the corridor, and every flat
 * with its own rooms and furniture (from the flat plans). The flats are fitted out one after
 * another. Click a flat to open it. 1 unit = 1 metre.
 */

const FT = 0.3048;
const WALL: Block['colors'] = ['#f1e9dc', '#ddd0bc', '#3b2f27'];
const bhkOf = (f: { label: string; typeId: string }) => (f.typeId === 'suite' ? 5 : Math.min(6, Number(f.label.match(/\d/)?.[0] ?? 5)));

export default function Plate3D({
  tower,
  level = 'typical',
  units,
  onOpenUnit,
  turn = 0,
  runKey,
  ref,
}: {
  tower: Tower;
  level?: PlateLevel;
  units?: Map<string, UnitPlan>;
  onOpenUnit?: (key: string) => void;
  turn?: number;
  runKey?: unknown;
  ref?: Ref<SVGSVGElement>;
}) {
  const p = level === 'typical' || !tower.suites ? tower.plate : tower.suites[level];
  const suiteFlats = p.flats.filter((f) => f.typeId === 'suite');
  const keyOf = (f: (typeof p.flats)[number]) => (f.typeId === 'suite' ? unitKeyFor(f, tower.suites?.entries[suiteFlats.indexOf(f)]) : unitKeyFor(f));
  const t = useClock(true, `${tower.id}-${level}-${String(runKey)}`, 2.6 + p.flats.length * 0.22);

  const front = turnSide('S', turn);
  const view = makeView(p.length, p.depth, front, 0.66, 0.92);
  const fs = r2(Math.max(0.7, Math.min(1.3, p.length / 48)));

  const floors: { key: string; r: Rect; fill: string; open?: () => void }[] = [];
  const blocks: Block[] = [];
  const outside: Rect[] = [];
  const tags: { key: string; x: number; y: number; text: string; color: string }[] = [];

  // Slab, corridor and shafts.
  // The slab sits under everything, so it is drawn first rather than sorted with the rest.
  const slab: Block = { key: 'slab', r: { x: 0, y: 0, w: p.length, h: p.depth }, z0: -0.35, z1: 0, colors: ['#d8cfbf', '#c7bca9', '#e9e2d6'] };
  floors.push({ key: 'corr', r: p.corridor, fill: '#f2eee6' });
  p.services.forEach((b, i) => blocks.push({ key: `svc${i}`, r: b, z0: 0, z1: 1.4, colors: ['#d9d3c7', '#c9c2b4', '#bdb5a6'] }));

  // Core: a solid block with the lift shafts darker on top.
  const c = p.core.box;
  blocks.push({ key: 'core', r: c, z0: 0, z1: 2.8, colors: ['#d6d1c7', '#c3bdb1', '#e8e4dc'], start: 0, grow: 0.6, stroke: '#a8a092' });
  const liftW = Math.min(2.2, c.w / 2 - 0.4);
  for (let i = 0; i < p.core.lifts; i++) {
    const perRow = Math.max(1, Math.floor((c.w - 0.4) / (liftW + 0.2)));
    const x = c.x + 0.3 + (i % perRow) * (liftW + 0.2);
    const y = c.y + c.h - 0.3 - liftW - Math.floor(i / perRow) * (liftW + 0.2);
    blocks.push({ key: `lift${i}`, r: { x, y, w: liftW, h: liftW }, z0: 2.8, z1: 2.85, colors: ['#4b4a46', '#3d3c39', '#5d5b56'], start: 0.6 });
  }

  p.flats.forEach((f, i) => {
    const key = keyOf(f);
    const u = units?.get(key);
    const b = bhkOf(f);
    const open = onOpenUnit ? () => onOpenUnit(key) : undefined;
    const t0 = 0.5 + i * 0.22;
    let scene: HomeScene | null = null;
    if (u) {
      const { W, D } = plotSize(u.plan.plot);
      scene = homeScene(u.plan, level === 'upper' ? 1 : 0, { place: { ox: f.box.x, oy: f.box.y, sx: f.box.w / W, sy: f.box.h / D, sz: FT }, wallH: 4.5, t0, site: false, key: `u${i}` });
      outside.push(...scene.outside);
      floors.push(...scene.floors.map((fl) => ({ ...fl, open })));
      blocks.push(...scene.blocks.map((bl) => ({ ...bl, onClick: open, title: `${f.label} · ${f.carpet.toLocaleString('en-IN')} sq ft · click to open` })));
    } else {
      floors.push({ key: `ff${i}`, r: f.box, fill: FLAT_FILL[b], open });
      const th = 0.2;
      const bx = f.box;
      [
        { x: bx.x, y: bx.y, w: bx.w, h: th },
        { x: bx.x, y: bx.y + bx.h - th, w: bx.w, h: th },
        { x: bx.x, y: bx.y, w: th, h: bx.h },
        { x: bx.x + bx.w - th, y: bx.y, w: th, h: bx.h },
      ].forEach((r, k) => blocks.push({ key: `fw${i}-${k}`, r, z0: 0, z1: 1.3, colors: WALL, start: t0, grow: 0.6, onClick: open }));
    }
    tags.push({ key: `tag${i}`, x: f.box.x + f.box.w / 2, y: f.box.y + f.box.h / 2, text: `${f.label} · ${f.carpet.toLocaleString('en-IN')} sq ft`, color: FLAT_STROKE[b] });
  });

  const sorted = sortBlocks(view, blocks);
  const vb = fit(view, outside, 5, 0.08);

  return (
    <svg ref={ref} viewBox={vb.join(' ')} className="h-full w-full" role="img" aria-label={`${tower.label}, ${level} floor in 3D: ${p.flats.length} homes`} style={{ fontFamily: 'var(--font-sans)' }}>
      <BlockShape view={view} b={slab} t={Infinity} />
      {floors.map((fl) => (
        <polygon key={fl.key} points={view.flat(fl.r)} fill={fl.fill} onClick={fl.open} style={fl.open ? { cursor: 'pointer' } : undefined} />
      ))}
      {sorted.map((b) => (
        <BlockShape key={b.key} view={view} b={b} t={t} />
      ))}
      {(() => {
        const [x, y] = view.at(c.x + c.w / 2, c.y + c.h / 2, 3.4);
        return (
          <text x={x} y={y} textAnchor="middle" fontSize={fs * 0.7} fontWeight={700} fill="#4a4740" stroke="#f4f1ea" strokeWidth={fs * 0.22} paintOrder="stroke" letterSpacing="0.12em" style={{ pointerEvents: 'none' }}>
            CORE · {p.core.lifts} LIFTS · {p.core.stairs} STAIR{p.core.stairs > 1 ? 'S' : ''}
          </text>
        );
      })()}
      {tags.map((tg, i) => {
        const [x, y] = view.at(tg.x, tg.y, 2.4);
        const w = tg.text.length * fs * 0.42 + fs;
        return (
          <g key={tg.key} opacity={ease((t - (1.4 + i * 0.22)) / 0.5)} style={{ pointerEvents: 'none' }}>
            <rect x={x - w / 2} y={y - fs * 0.75} width={w} height={fs * 1.3} rx={fs * 0.3} fill="#fff" fillOpacity={0.92} stroke={tg.color} strokeWidth={fs * 0.06} />
            <text x={x} y={y - fs * 0.07} textAnchor="middle" dominantBaseline="middle" fontSize={fs * 0.62} fontWeight={700} fill="#1a1f2e">
              {tg.text}
            </text>
          </g>
        );
      })}
      <text x={vb[0] + vb[2] / 2} y={vb[1] + vb[3] - fs * 0.6} textAnchor="middle" fontSize={fs * 0.72} fill="#6b6457">
        {tower.label} · {level === 'typical' ? 'typical floor' : `suite floor, ${level} level`} · {p.flats.length} homes · efficiency {Math.round(p.efficiency * 100)}% · click a flat to open it
      </text>
    </svg>
  );
}
