'use client';

import type { Ref } from 'react';
import { floorsLabel } from '@/lib/project/massing';
import type { ShopBlock } from '@/lib/project/types';
import { BlockShape, ease, fit, makeView, r2, sortBlocks, turnSide, useClock, type Block, type Rect } from '../iso/engine';

/**
 * One floor of the shopping block, cut away in 3D: glazed shop fronts facing the road, the
 * partitions, a counter and shelving in every shop (aisles in the anchor store), the service
 * corridor behind and the stair and lift core. The shops are fitted out one after another.
 * The block's own frame: x along the road, y away from it (0 = shop fronts). 1 unit = 1 metre.
 */

const WALL: Block['colors'] = ['#f1e9dc', '#ddd0bc', '#3b2f27'];
const GLASS: Block['colors'] = ['#bcd6da', '#a9c6cb', '#5b7a80'];
const WOOD: Block['colors'] = ['#a87c55', '#94694a', '#c19a72'];
const SHELF: Block['colors'] = ['#d9d4ca', '#c8c2b6', '#ece8e0'];
const AWNINGS: Block['colors'][] = [
  ['#b5704f', '#a1603f', '#c98a68'],
  ['#5f7d6e', '#516c5f', '#7a988a'],
  ['#c49a3c', '#ad8632', '#d9b35a'],
  ['#6d6a8f', '#5d5a7c', '#8784a8'],
];
const WALL_H = 2.6; // cut-away height
const TH = 0.15;

/** A wall cut into pieces about 1 m long, so it sorts correctly against what stands beside it. */
function wall(key: string, r: Rect, z1: number, colors: Block['colors'], start: number, extra: Partial<Block> = {}): Block[] {
  const along = r.w >= r.h;
  const len = along ? r.w : r.h;
  const n = Math.max(1, Math.round(len));
  return Array.from({ length: n }, (_, i) => {
    const a = (len / n) * i;
    const piece = along ? { x: r.x + a, y: r.y, w: len / n, h: r.h } : { x: r.x, y: r.y + a, w: r.w, h: len / n };
    return { key: `${key}-${i}`, r: piece, z0: 0, z1, colors, start, grow: 0.6, ...extra };
  });
}

export default function Shops3D({ shops: sh, level, turn = 0, runKey, ref }: { shops: ShopBlock; level: 'ground' | 'upper'; turn?: number; runKey?: unknown; ref?: Ref<SVGSVGElement> }) {
  const L = sh.length;
  const Dp = sh.depth;
  const units = level === 'ground' ? sh.ground : sh.upper;
  const t = useClock(true, `shops-${level}-${String(runKey)}`, 2.6 + units.length * 0.18);

  // The road is on the y = 0 side, so the camera starts there.
  const front = turnSide('N', turn);
  const view = makeView(L, Dp, front, 0.64, 0.92);
  const fs = r2(Math.max(0.6, Math.min(1.3, L / 52)));

  const road: Rect = { x: -5, y: -10, w: L + 10, h: 5.5 };
  const pavement: Rect = { x: -5, y: -4.5, w: L + 10, h: 4.5 };
  const slab: Block = { key: 'slab', r: { x: 0, y: 0, w: L, h: Dp }, z0: -0.35, z1: 0, colors: ['#d8cfbf', '#c7bca9', '#e9e2d6'] };

  const floors: { key: string; r: Rect; fill: string }[] = [{ key: 'corr', r: sh.corridor, fill: '#f2eee6' }];
  const blocks: Block[] = [];
  const tags: { key: string; x: number; y: number; text: string; anchor: boolean }[] = [];

  if (sh.core) {
    blocks.push({ key: 'core', r: sh.core, z0: 0, z1: 2.8, colors: ['#d6d1c7', '#c3bdb1', '#e8e4dc'], start: 0, grow: 0.6, stroke: '#a8a092' });
    const c = sh.core;
    const lift = Math.min(2, c.w / 2 - 0.3, c.h - 0.6);
    if (lift > 0.8) blocks.push({ key: 'lift', r: { x: c.x + c.w - lift - 0.3, y: c.y + 0.3, w: lift, h: lift }, z0: 2.8, z1: 2.85, colors: ['#4b4a46', '#3d3c39', '#5d5b56'], start: 0.6 });
  }

  units.forEach((u, i) => {
    const b = u.box;
    const anchor = 'anchor' in u && !!u.anchor;
    const t0 = 0.4 + i * 0.18;
    floors.push({ key: `sf${i}`, r: b, fill: anchor ? '#e7d3df' : i % 2 ? '#efe3ea' : '#f4ebf1' });

    // Partitions and the back wall; the front is a glazed shop front on a low plinth.
    blocks.push(...wall(`l${i}`, { x: b.x, y: b.y, w: TH, h: b.h }, WALL_H, WALL, t0));
    blocks.push(...wall(`r${i}`, { x: b.x + b.w - TH, y: b.y, w: TH, h: b.h }, WALL_H, WALL, t0));
    blocks.push(...wall(`b${i}`, { x: b.x, y: b.y + b.h - TH, w: b.w, h: TH }, WALL_H, WALL, t0));
    const fr: Rect = { x: b.x + TH, y: b.y, w: b.w - 2 * TH, h: TH };
    blocks.push(...wall(`p${i}`, fr, 0.3, WALL, t0));
    blocks.push(...wall(`g${i}`, fr, WALL_H, GLASS, t0 + 0.15, { z0: 0.3, opacity: 0.55 }));
    if (level === 'ground') {
      // A coloured awning over the pavement.
      blocks.push({ key: `aw${i}`, r: { x: b.x + 0.3, y: b.y - 1.1, w: b.w - 0.6, h: 1 }, z0: 2.75, z1: 2.95, colors: AWNINGS[i % AWNINGS.length], start: t0 + 0.6, grow: 0.3 });
    }

    // Fit-out.
    const s = t0 + 0.7;
    if (anchor) {
      for (let x = b.x + 2; x + 0.9 < b.x + b.w - 1.5; x += 2.6) {
        blocks.push({ key: `ai${i}-${Math.round(x * 10)}`, r: { x, y: b.y + 4, w: 0.9, h: Math.max(1, b.h - 7) }, z0: 0, z1: 1.7, colors: SHELF, start: s + (x - b.x) * 0.01, grow: 0.4 });
      }
      for (let k = 0; k < Math.min(4, Math.floor(b.w / 5)); k++) {
        blocks.push({ key: `co${i}-${k}`, r: { x: b.x + 1.5 + k * 3, y: b.y + 1.4, w: 1.6, h: 0.7 }, z0: 0, z1: 1, colors: WOOD, start: s, grow: 0.4 });
      }
    } else {
      if (b.w > 2.4) blocks.push({ key: `co${i}`, r: { x: b.x + b.w * 0.5, y: b.y + Math.min(1.6, b.h * 0.25), w: b.w * 0.35, h: 0.6 }, z0: 0, z1: 1, colors: WOOD, start: s, grow: 0.4 });
      blocks.push({ key: `bs${i}`, r: { x: b.x + TH + 0.2, y: b.y + b.h - TH - 0.6, w: b.w - 2 * TH - 0.4, h: 0.5 }, z0: 0, z1: 2.1, colors: SHELF, start: s + 0.1, grow: 0.4 });
      if (b.h > 5) blocks.push({ key: `ss${i}`, r: { x: b.x + TH + 0.1, y: b.y + 2.4, w: 0.45, h: b.h - 3.6 }, z0: 0, z1: 1.9, colors: SHELF, start: s + 0.2, grow: 0.4 });
    }
    tags.push({ key: `tag${i}`, x: b.x + b.w / 2, y: b.y + b.h / 2, text: b.w >= 6 || anchor ? `${u.label} · ${u.carpet.toLocaleString('en-IN')} sq ft` : u.label, anchor });
  });

  const sorted = sortBlocks(view, blocks);
  const vb = fit(view, level === 'ground' ? [road, pavement] : [], 4, 0.06);
  const [lx, ly] = view.at(road.x + road.w / 2, road.y + road.h / 2);
  // The road runs along x: across the picture when looking from north or south.
  const roadAlongView = front === 'N' || front === 'S';

  return (
    <svg ref={ref} viewBox={vb.join(' ')} className="h-full w-full" role="img" aria-label={`Shopping block, ${level} floor in 3D: ${units.length} shops`} style={{ fontFamily: 'var(--font-sans)' }}>
      {level === 'ground' && (
        <>
          <polygon points={view.flat(road)} fill="#cfc5b6" />
          <polygon points={view.flat(pavement)} fill="#e4ddd0" />
          <text x={lx} y={ly} textAnchor="middle" dominantBaseline="middle" fontSize={fs * 0.8} fill="#8a7c6b" letterSpacing="0.3em" transform={`rotate(${roadAlongView ? view.angle : -view.angle} ${lx} ${ly})`}>
            MAIN ROAD
          </text>
        </>
      )}
      <BlockShape view={view} b={slab} t={Infinity} />
      {floors.map((fl) => (
        <polygon key={fl.key} points={view.flat(fl.r)} fill={fl.fill} />
      ))}
      {sorted.map((b) => (
        <BlockShape key={b.key} view={view} b={b} t={t} />
      ))}
      {sh.core &&
        (() => {
          const c = sh.core;
          const [x, y] = view.at(c.x + c.w / 2, c.y + c.h / 2, 3.4);
          return (
            <text x={x} y={y} textAnchor="middle" fontSize={fs * 0.6} fontWeight={700} fill="#4a4740" stroke="#f4f1ea" strokeWidth={fs * 0.22} paintOrder="stroke" letterSpacing="0.12em" style={{ pointerEvents: 'none' }}>
              STAIR · LIFT · WC
            </text>
          );
        })()}
      {tags.map((tg, i) => {
        const [x, y] = view.at(tg.x, tg.y, 3);
        const f = tg.anchor ? fs : fs * 0.8;
        const w = tg.text.length * f * 0.42 + f;
        return (
          <g key={tg.key} opacity={ease((t - (1.2 + i * 0.18)) / 0.5)} style={{ pointerEvents: 'none' }}>
            <rect x={x - w / 2} y={y - f * 0.75} width={w} height={f * 1.3} rx={f * 0.3} fill="#fff" fillOpacity={0.92} stroke="#a5708f" strokeWidth={f * 0.06} />
            <text x={x} y={y - f * 0.07} textAnchor="middle" dominantBaseline="middle" fontSize={f * 0.62} fontWeight={700} fill="#1a1f2e">
              {tg.text}
            </text>
          </g>
        );
      })}
      <text x={vb[0] + vb[2] / 2} y={vb[1] + vb[3] - fs * 0.5} textAnchor="middle" fontSize={fs * 0.62} fill="#6b6457">
        Shopping block · {level === 'ground' ? 'ground floor' : `upper floor (×${sh.floors - 1})`} · {floorsLabel(sh.floors, false)} · {units.length} shops on this floor
      </text>
    </svg>
  );
}
