'use client';

import { useEffect, useRef, useState, type Ref } from 'react';
import type { Layout } from '@/lib/schema';
import { plotSize } from '@/lib/solver/geometry';
import { BlockShape, ease, fit, makeView, r2, sortBlocks, Tree, turnSide, useClock } from '../iso/engine';
import { homeScene } from '../iso/home';

/**
 * A real INDUS home in 3D: a cut-away "doll's house" view of one floor, with the road (or, for a
 * flat, the corridor) at the front. The walls rise, then the furniture, the car and the trees
 * appear. 1 unit = 1 foot. `turn` walks the camera round the house a quarter at a time.
 */
export default function House3D({
  layout: l,
  floor = 0,
  turn = 0,
  roadLabel = 'ROAD',
  start = 'view',
  className = '',
  ref,
}: {
  layout: Layout;
  floor?: number;
  turn?: number;
  roadLabel?: string;
  /** 'view': build when scrolled into view (landing page); 'now': build at once (studio). */
  start?: 'view' | 'now';
  className?: string;
  ref?: Ref<SVGSVGElement>;
}) {
  const own = useRef<SVGSVGElement>(null);
  const [seen, setSeen] = useState(start === 'now');
  useEffect(() => {
    if (start === 'now' || !own.current) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (setSeen(true), io.disconnect()), { threshold: 0.3 });
    io.observe(own.current);
    return () => io.disconnect();
  }, [start]);
  const t = useClock(seen, `${l.id}-${floor}`, 4.5);
  // Before it starts, draw nothing above the floor (the server renders this state too).
  const now = seen ? t : 0;

  const { W, D } = plotSize(l.plot);
  const front = turnSide(l.plot.roadSide, turn);
  const view = makeView(W, D, front);
  const scene = homeScene(l, floor, { site: true });
  const blocks = sortBlocks(view, scene.blocks);
  const road = { N: { x: -6, y: -9, w: W + 12, h: 8.5 }, S: { x: -6, y: D + 0.5, w: W + 12, h: 8.5 }, E: { x: W + 0.5, y: -6, w: 8.5, h: D + 12 }, W: { x: -9, y: -6, w: 8.5, h: D + 12 } }[l.plot.roadSide];
  const vb = fit(view, [road, ...scene.outside], 8);
  const fs = Math.max(W, D) / 46;
  const [lx, ly] = view.at(road.x + road.w / 2, road.y + road.h / 2);
  // Is the road running across the picture (x across when looking from north or south)?
  const roadAlongView = (l.plot.roadSide === 'N' || l.plot.roadSide === 'S') === (front === 'N' || front === 'S');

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
      aria-label={`3D view: ${(l.floors[floor] ?? l.floors[0]).rooms.map((r) => r.label).join(', ')}`}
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
      {floor === 0 &&
        l.open.map((o, i) => (
          <polygon key={`o${i}`} points={view.flat(o)} fill={o.kind === 'lawn' ? '#b9c9a0' : '#d6cfc3'} stroke={o.kind === 'lawn' ? '#9fb487' : '#c2b9ab'} strokeWidth={0.12} />
        ))}
      {scene.floors.map((f) => (
        <polygon key={f.key} points={view.flat(f.r)} fill={f.fill} />
      ))}
      {blocks.map((b) => (
        <BlockShape key={b.key} view={view} b={b} t={now} />
      ))}
      {scene.greens.map((g, i) => (
        <Tree key={`g${i}`} view={view} x={g.x} y={g.y} r={g.r} h={g.h} grow={ease((now - g.start) / 0.6)} />
      ))}
      {scene.labels.map((lb) => {
        const [x, y] = view.at(lb.x, lb.y, lb.z);
        return (
          <text key={lb.key} x={x} y={y} textAnchor="middle" fontSize={fs} fill="#3a2e26" stroke="#fbf6ee" strokeWidth={r2(fs * 0.28)} paintOrder="stroke" opacity={ease((now - 1.8) / 0.6)} style={{ fontFamily: 'var(--font-sans)', letterSpacing: '0.06em', fontWeight: 600 }}>
            {lb.text}
          </text>
        );
      })}
    </svg>
  );
}

