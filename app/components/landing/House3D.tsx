'use client';

import { useEffect, useMemo, useRef, useState, type Ref } from 'react';
import type { Layout } from '@/lib/schema';
import { plotSize } from '@/lib/solver/geometry';
import { isTerrace, roofLevel } from '@/lib/solver/roof';
import { BlockShape, ease, fit, makeView, r2, sortBlocks, Tree, turnSide, useClock, type Rect } from '../iso/engine';
import { homeScene, roofScene, STOREY, storeyShell } from '../iso/home';

/**
 * A real INDUS home in 3D: a cut-away "doll's house" view of one floor, with the road (or, for a
 * flat, the corridor) at the front. The walls rise, then the furniture, the car and the trees
 * appear. 1 unit = 1 foot. `turn` walks the camera round the house a quarter at a time.
 * `stacked` stands an upper floor on the storeys below it, with the parking and garden around them.
 * `outside` shows the finished house: every storey closed, and the roof terrace on top.
 */
export default function House3D({
  layout: l,
  floor = 0,
  turn = 0,
  roadLabel = 'ROAD',
  start = 'view',
  stacked = false,
  outside = false,
  furniture = true,
  marked,
  onSelect,
  className = '',
  ref,
}: {
  layout: Layout;
  floor?: number;
  turn?: number;
  roadLabel?: string;
  /** 'view': build when scrolled into view (landing page); 'now': build at once (studio); 'done': already built (print). */
  start?: 'view' | 'now' | 'done';
  stacked?: boolean;
  outside?: boolean;
  furniture?: boolean;
  /** Room ids shown in the accent colour. */
  marked?: (string | null)[];
  onSelect?: (roomId: string) => void;
  className?: string;
  ref?: Ref<SVGSVGElement>;
}) {
  const own = useRef<SVGSVGElement>(null);
  const [seen, setSeen] = useState(start !== 'view');
  useEffect(() => {
    if (start !== 'view' || !own.current) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (setSeen(true), io.disconnect()), { threshold: 0.3 });
    io.observe(own.current);
    return () => io.disconnect();
  }, [start]);
  // A floor planned as an open terrace is the roof, too.
  const roof = outside || (stacked && isTerrace(l, floor));
  const t = useClock(seen && start !== 'done', `${l.id}-${outside ? 'outside' : floor}`, 4.5);
  // Before it starts, draw nothing above the floor (the server renders this state too).
  const now = seen ? t : 0;

  const { W, D } = plotSize(l.plot);
  const front = turnSide(l.plot.roadSide, turn);
  const level = roof ? roofLevel(l) : stacked ? floor : 0; // storeys under what is shown
  const lift = level * STOREY;
  // Kept between frames, so pieces that have finished growing are not drawn again.
  const { view, scene, blocks, below, cars, near, top } = useMemo(() => {
    // From outside, the camera stands lower, nearer to how the house looks from the street.
    const view = outside ? makeView(W, D, front, 0.44, 1) : makeView(W, D, front);
    const scene = roof
      ? homeScene({ ...l, floors: [{ level, rooms: [], doors: [], windows: [], furniture: [] }] }, 0, { site: true, lift })
      : homeScene(l, floor, { site: true, lift, furniture, ...(stacked ? { stairs: 'up' as const } : {}) });
    // From outside the storeys rise one after the other; under an opened floor they are simply there.
    const pace = (k: number) => (outside ? { t0: k * 0.5, grow: 0.45 } : {});
    if (outside) scene.slabs = scene.slabs.map((b) => ({ ...b, start: level * 0.5 }));
    const house = view.span(l.building);
    // On the camera's side of the house: drawn over it. Everything else outside is behind it.
    const near = (r: Rect) => {
      const s = view.span(r);
      return (s.w0 + s.w1) / 2 < house.w0 + 0.1 || (s.u0 + s.u1) / 2 > house.u1 - 0.1;
    };
    return {
      view,
      scene,
      blocks: sortBlocks(view, scene.blocks),
      top: roof ? roofScene(l, outside ? level * 0.5 : 0) : undefined,
      below: Array.from({ length: level }, (_, k) => storeyShell(l, k, pace(k))).map((s) => {
        const [far, close] = [false, true].map((n) => sortBlocks(view, s.balconies.filter((b) => near(b.r) === n)));
        return [...s.slabs, ...far, ...sortBlocks(view, s.walls), ...close];
      }),
      cars: sortBlocks(view, scene.cars),
      near,
    };
  }, [l, floor, front, level, lift, furniture, stacked, outside, roof, W, D]);
  const road = { N: { x: -6, y: -9, w: W + 12, h: 8.5 }, S: { x: -6, y: D + 0.5, w: W + 12, h: 8.5 }, E: { x: W + 0.5, y: -6, w: 8.5, h: D + 12 }, W: { x: -9, y: -6, w: 8.5, h: D + 12 } }[l.plot.roadSide];
  const vb = fit(view, [road, ...scene.outside], (roof ? 14 : 8) + lift);
  const fs = (Math.max(W, D) / 46) * (1 + lift / 50); // a taller picture is shown smaller
  const [lx, ly] = view.at(road.x + road.w / 2, road.y + road.h / 2);
  // Is the road running across the picture (x across when looking from north or south)?
  const roadAlongView = (l.plot.roadSide === 'N' || l.plot.roadSide === 'S') === (front === 'N' || front === 'S');

  /** Whether the cabin's door is on one of the two sides the camera sees. */
  const nearCabin = ({ door, cabin }: ReturnType<typeof roofScene>) => {
    const [d, c] = [view.span(door!.r), view.span(cabin[0].r)];
    return d.w1 <= c.w0 + 0.05 || d.u0 >= c.u1 - 0.05;
  };
  const outdoors = (front: boolean) => (
    <>
      {cars.filter((b) => near(b.r) === front).map((b) => (
        <BlockShape key={b.key} view={view} b={b} t={now} />
      ))}
      {scene.greens.map((g, i) =>
        near({ x: g.x, y: g.y, w: 0, h: 0 }) === front ? <Tree key={`g${i}`} view={view} x={g.x} y={g.y} r={g.r} h={g.h} grow={ease((now - g.start) / 0.6)} /> : null,
      )}
    </>
  );

  return (
    <svg
      ref={(el) => {
        own.current = el;
        if (typeof ref === 'function') ref(el);
        else if (ref) (ref as { current: SVGSVGElement | null }).current = el;
      }}
      viewBox={vb.join(' ')}
      className={className}
      role="img"
      aria-label={outside ? '3D view: the finished house from outside' : `3D view: ${(l.floors[floor] ?? l.floors[0]).rooms.map((r) => r.label).join(', ')}`}
    >
      <polygon points={view.flat({ x: 0, y: 0, w: W, h: D })} fill="#ebe1cf" stroke="#c9b496" strokeWidth={0.15} />
      <polygon points={view.flat(road)} fill="#cfc5b6" />
      <text
        x={lx}
        y={ly}
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize={fs * 0.9}
        fill="#8a7c6b"
        transform={`rotate(${roadAlongView ? view.angle : -view.angle} ${lx} ${ly})`}
        style={{ fontFamily: 'var(--font-sans)', letterSpacing: '0.3em' }}
      >
        {roadLabel}
      </text>
      {(floor === 0 || lift > 0) &&
        l.open.map((o, i) => (
          <polygon key={`o${i}`} points={view.flat(o)} fill={o.kind === 'lawn' ? '#b9c9a0' : '#d6cfc3'} stroke={o.kind === 'lawn' ? '#9fb487' : '#c2b9ab'} strokeWidth={0.12} />
        ))}
      {outdoors(false)}
      {below.map((s, k) => (
        <g key={`below${k}`}>
          {s.map((b) => (
            <BlockShape key={b.key} view={view} b={b} t={now} />
          ))}
        </g>
      ))}
      {/* With storeys below, what stands in front of the house is lower than this floor and its balconies. */}
      {lift > 0 && outdoors(true)}
      {scene.slabs.map((b) => (
        <BlockShape key={b.key} view={view} b={b} t={now} />
      ))}
      {(!outside || now >= level * 0.5) && scene.floors.map((f) => (
        <polygon
          key={f.key}
          points={view.flat(f.r, lift)}
          fill={roof ? '#dccfba' : f.room && marked?.includes(f.room) ? '#ff9a6b' : f.fill}
          onClick={f.room && onSelect ? () => onSelect(f.room!) : undefined}
          style={f.room && onSelect ? { cursor: 'pointer' } : undefined}
        />
      ))}
      {/* Clicks go through furniture and walls to the room they stand in. */}
      <g style={onSelect ? { pointerEvents: 'none' } : undefined}>
        {blocks.map((b) => (
          <BlockShape key={b.key} view={view} b={b} t={now} />
        ))}
      </g>
      {/* The roof, from the back: far parapet, the stair cabin with its door, near parapet. */}
      {top &&
        [
          ...sortBlocks(view, top.rim.filter((b) => !near(b.r))),
          ...(top.door && !nearCabin(top) ? [top.door] : []),
          ...top.cabin,
          ...(top.door && nearCabin(top) ? [top.door] : []),
          ...top.top,
          ...sortBlocks(view, top.rim.filter((b) => near(b.r))),
        ].map((b) => <BlockShape key={b.key} view={view} b={b} t={now} />)}
      {lift === 0 && outdoors(true)}
      {scene.labels.map((lb) => {
        const [x, y] = view.at(lb.x, lb.y, lb.z);
        return (
          <text key={lb.key} x={x} y={y} textAnchor="middle" fontSize={fs} fill="#3a2e26" stroke="#fbf6ee" strokeWidth={r2(fs * 0.28)} paintOrder="stroke" opacity={ease((now - 1.8) / 0.6)} style={{ pointerEvents: 'none', fontFamily: 'var(--font-sans)', letterSpacing: '0.06em', fontWeight: 600 }}>
            {lb.text}
          </text>
        );
      })}
    </svg>
  );
}

