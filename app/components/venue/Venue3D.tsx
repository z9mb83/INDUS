'use client';

import { useMemo } from 'react';
import type { VenueLayout } from '@/lib/venue/layout';
import type { Furnished } from '@/lib/venue/furnish';
import { CREWS, crewAt, venueScene, type Crew } from '@/lib/venue/scene';
import { drawOrder, makeOrbit, mix, orbitBox, points, type Orbit } from '@/lib/iso/orbit';
import type { SceneBlock } from '@/lib/venue/scene';
import { ease, r2, useClock } from '../iso/engine';
import { lineOf, roadOf, shade, textSize } from './paint';

const ORDER: Crew[] = ['layout', 'equipment', 'seating', 'parking'];

/**
 * A venue floor in 3D, cut away so the rooms can be seen into. On `runKey` the agents build it: the
 * layout agent marks out the rooms as the walls rise, then the equipment, seating and parking agents
 * each place their items one after another (a marker shows where each is working). `turn` is
 * the camera's angle round the plan in degrees. 1 unit = 1 foot; the guest road is the top of the plan.
 * `fill` fits the drawing to its box, with the agents' progress over it only while they build.
 */
export default function Venue3D({
  layout,
  furnished,
  floor = 0,
  turn = 0,
  runKey,
  build = true,
  roadLabel = 'ROAD',
  fill = false,
}: {
  layout: VenueLayout;
  furnished: Furnished | null;
  floor?: 0 | 1;
  turn?: number;
  runKey: unknown;
  build?: boolean;
  roadLabel?: string;
  fill?: boolean;
}) {
  const scene = useMemo(() => venueScene(layout, furnished, floor), [layout, furnished, floor]);
  // The build's length is fixed when it starts: a later edit redraws the scene without building it again.
  const until = useMemo(() => scene.duration, [runKey, floor]); // eslint-disable-line react-hooks/exhaustive-deps
  const t = useClock(build, `${String(runKey)}-${floor}`, until);
  const { W, D } = scene;
  const view = makeOrbit(W, D, turn);
  // Right for every angle until the camera crosses an axis, so turning does not sort again.
  const blocks = useMemo(() => drawOrder(scene.blocks, view.near), [view.quadrant, scene]); // eslint-disable-line react-hooks/exhaustive-deps
  const road = roadOf(W);
  const vb = useMemo(() => orbitBox(W, D, [roadOf(W)], 12), [W, D]);
  const fs = r2(textSize(W, D));
  const [lx, ly] = view.at(W / 2, road.y + road.h / 2);
  const building = t !== Infinity;
  const markers = building ? ORDER.map((c) => ({ c, at: crewAt(scene, c, t) })).filter((m) => m.at && !m.at.done) : [];
  const status = ORDER.map((c) => ({ c, at: crewAt(scene, c, t) })).filter((m) => m.at);

  return (
    <div className={fill ? 'relative h-full' : undefined}>
      <svg viewBox={vb.join(' ')} className={fill ? 'h-full w-full' : 'h-auto w-full'} role="img" aria-label={`3D view of the ${floor ? 'upper floor' : 'ground floor'}, built by the agents`}>
        <polygon points={view.flat({ x: 0, y: 0, w: W, h: D })} fill="#ebe5d8" stroke="#c9bea9" strokeWidth={0.2} />
        <polygon points={view.flat(road)} fill="#5b625d" />
        <text x={lx} y={ly} textAnchor="middle" dominantBaseline="middle" fontSize={fs} fill="#e9eee9" transform={`rotate(${view.textAngle} ${lx} ${ly})`} style={{ fontFamily: 'var(--font-sans)', letterSpacing: '0.3em' }}>
          {roadLabel}
        </text>
        {scene.floors.map((f) => (
          <polygon key={f.key} points={view.flat(f.r)} fill={f.fill} stroke={f.stroke} strokeWidth={f.stroke ? 0.18 : 0} opacity={ease((t - f.start) / 0.4)} />
        ))}
        {blocks.map((b) => (
          <Piece key={b.key} view={view} b={b} t={t} />
        ))}
        {/* The agents at work: a pin over the item each is placing, with its name. */}
        {markers.map(({ c, at }) => {
          const [bx, by] = view.at(at!.x, at!.y, at!.z);
          const [px, py] = view.at(at!.x, at!.y, at!.z + 7);
          const col = CREWS[c].color;
          return (
            <g key={c} pointerEvents="none">
              <line x1={bx} y1={by} x2={px} y2={py} stroke={col} strokeWidth={r2(fs * 0.12)} strokeDasharray={`${r2(fs * 0.3)} ${r2(fs * 0.2)}`} />
              <circle cx={bx} cy={by} r={r2(fs * 0.35)} fill={col} opacity={0.35} />
              <circle cx={px} cy={py} r={r2(fs * 0.55)} fill={col} stroke="#fff" strokeWidth={r2(fs * 0.15)} />
              <text x={px + fs * 0.9} y={py + fs * 0.35} fontSize={r2(fs * 0.95)} fill={col} stroke="#fbf8f2" strokeWidth={r2(fs * 0.3)} paintOrder="stroke" style={{ fontFamily: 'var(--font-sans)', fontWeight: 600 }}>
                {at!.label.split(/[,(]/)[0]}
              </text>
            </g>
          );
        })}
        {scene.labels.map((lb) => {
          const [x, y] = view.at(lb.x, lb.y, lb.z);
          return (
            <text
              key={lb.key}
              x={x}
              y={y}
              textAnchor="middle"
              fontSize={r2(fs * 0.85)}
              fill="#3a2e26"
              stroke="#fbf6ee"
              strokeWidth={r2(fs * 0.25)}
              paintOrder="stroke"
              opacity={building ? ease((t - scene.duration + 0.8) / 0.6) : 1}
              pointerEvents="none"
              style={{
                fontFamily: 'var(--font-sans)',
                letterSpacing: '0.06em',
                fontWeight: 600,
              }}
            >
              {lb.text}
            </text>
          );
        })}
      </svg>
      {(!fill || building) && (
        <ul className={`flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-3 ${fill ? 'pointer-events-none absolute inset-x-3 top-3' : 'mt-2'}`}>
          {status.map(({ c, at }) => (
            <li key={c} className="inline-flex min-w-0 items-center gap-1.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: CREWS[c].color }} />
              <span className="font-medium text-ink-2">{CREWS[c].name}</span>
              <span className="max-w-[14rem] truncate">{!building || at!.done ? (c === 'layout' ? `${at!.n} rooms marked out` : `${at!.n} placed`) : `${at!.label.split(/[,(]/)[0]} · ${at!.i} of ${at!.n}`}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** One box: its top and the two sides turned toward the camera, risen as far as time t. */
function Piece({ view, b, t }: { view: Orbit; b: SceneBlock; t: number }) {
  const k = b.grow ? ease((t - (b.start ?? 0)) / b.grow) : t >= (b.start ?? 0) ? 1 : 0;
  if (k <= 0) return null;
  const { x, y, w, h } = b.r;
  const z1 = b.z0 + (b.z1 - b.z0) * k;
  const wall = (x0: number, y0: number, x1: number, y1: number) => points([view.at(x0, y0, b.z0), view.at(x1, y1, b.z0), view.at(x1, y1, z1), view.at(x0, y0, z1)]);
  const nx = view.near.x > 0 ? x + w : x;
  const ny = view.near.y > 0 ? y + h : y;
  const line = { stroke: b.stroke, strokeWidth: lineOf(b), strokeLinejoin: 'round' as const };
  return (
    <g opacity={b.opacity}>
      {b.title && <title>{b.title}</title>}
      <polygon points={wall(nx, y, nx, y + h)} fill={mix(b.colors[0], b.colors[1], shade(view.facing.x))} {...line} />
      <polygon points={wall(x, ny, x + w, ny)} fill={mix(b.colors[0], b.colors[1], shade(view.facing.y))} {...line} />
      <polygon points={view.flat(b.r, z1)} fill={b.colors[2]} {...line} />
    </g>
  );
}
