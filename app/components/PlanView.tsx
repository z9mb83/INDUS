'use client';

import { useAccent } from './mode/ModeToggle';

import { forwardRef } from 'react';
import type { FloorPlan, Layout, PlacedRoom, Rect, RoomType } from '@/lib/schema';
import { interior } from '@/lib/solver/furniture';
import { plotSize } from '@/lib/solver/geometry';
import { markSpot, openingsOf } from '@/lib/solver/openings';
import { isRoof, PARAPET, roofOf, type Roof } from '@/lib/solver/roof';
import { ftIn } from './format';
import { DoorSymbol, FurnitureSymbol, INK, StairSymbol, WindowSymbol } from './symbols';

/** Floor finishes: plain floor for dry rooms, tile tint for wet and service rooms. */
const FLOOR: Partial<Record<RoomType, string>> = {
  bathroom: '#eef3f4',
  toilet: '#eef3f4',
  kitchen: '#f6f3ee',
  utility: '#f2f2ee',
  staircase: '#f7f6f3',
};
const FLOOR_DEFAULT = '#ffffff';
const PAPER = '#fffdf8';
const WALL_FILL = '#2a2e37';


/** Centre for a label of size w x h inside `inner`: the spot nearest the middle that covers the least furniture. */
function labelSpot(inner: Rect, w: number, h: number, items: Rect[]): [number, number] {
  const mx = inner.x + inner.w / 2;
  const my = inner.y + inner.h / 2;
  if (!items.length) return [mx, my];
  let best: [number, number] = [mx, my];
  let bestCost = Infinity;
  const xs = Math.max(0, inner.w - w);
  const ys = Math.max(0, inner.h - h);
  for (let i = 0; i <= 12; i++)
    for (let j = 0; j <= 12; j++) {
      const x = inner.x + (inner.w - xs) / 2 - w / 2 + (xs * i) / 12;
      const y = inner.y + (inner.h - ys) / 2 - h / 2 + (ys * j) / 12;
      let cover = 0;
      for (const f of items) {
        const ox = Math.min(x + w, f.x + f.w + 0.2) - Math.max(x, f.x - 0.2);
        const oy = Math.min(y + h, f.y + f.h + 0.2) - Math.max(y, f.y - 0.2);
        if (ox > 0 && oy > 0) cover += ox * oy;
      }
      const cost = cover * 10 + Math.hypot(x + w / 2 - mx, y + h / 2 - my);
      if (cost < bestCost) (bestCost = cost), (best = [x + w / 2, y + h / 2]);
    }
  return best;
}

function RoomLabel({ r, inner, items }: { r: PlacedRoom; inner: Rect; items: Rect[] }) {
  const short = Math.min(inner.w, inner.h);
  const font = Math.max(0.6, Math.min(0.95, short / 8));
  const name = r.label.replace(/^Bath \((.*)\)$/, 'Bath').toUpperCase();
  const dims = short > 4.5;
  const boxW = Math.max(name.length * font * 0.72, dims ? 15 * font * 0.78 * 0.6 : 0);
  const boxH = font * (dims ? 2.3 : 1.2);
  const [cx, cyMid] = labelSpot(inner, boxW, boxH, items);
  const cy = cyMid + (dims ? 0 : font * 0.35);
  const halo = { paintOrder: 'stroke' as const, stroke: '#ffffff', strokeWidth: font * 0.35, strokeLinejoin: 'round' as const };
  return (
    <g style={{ fontFamily: 'var(--font-sans)', pointerEvents: 'none' }}>
      <text x={cx} y={cy - font * 0.15} textAnchor="middle" fontSize={font} fontWeight={700} letterSpacing={font * 0.06} fill={INK} style={halo}>
        {name}
      </text>
      {dims && (
        <text x={cx} y={cy + font * 1.05} textAnchor="middle" fontSize={font * 0.78} fill="#3c4250" style={{ ...halo, fontFamily: 'var(--font-mono)' }}>
          {ftIn(inner.w)} × {ftIn(inner.h)}
        </text>
      )}
    </g>
  );
}

/** Dimension line with architectural ticks. */
function Dim({ x1, y1, x2, y2, label, offset }: { x1: number; y1: number; x2: number; y2: number; label: string; offset: [number, number] }) {
  const [ox, oy] = offset;
  const ax = x1 + ox;
  const ay = y1 + oy;
  const bx = x2 + ox;
  const by = y2 + oy;
  const vertical = Math.abs(x1 - x2) < 0.01;
  const tick = 0.35;
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  return (
    <g stroke={INK} strokeWidth={0.04} fill="none">
      <line x1={x1} y1={y1} x2={ax} y2={ay} strokeOpacity={0.45} />
      <line x1={x2} y1={y2} x2={bx} y2={by} strokeOpacity={0.45} />
      <line x1={ax} y1={ay} x2={bx} y2={by} />
      <line x1={ax - tick} y1={ay + tick} x2={ax + tick} y2={ay - tick} strokeWidth={0.07} />
      <line x1={bx - tick} y1={by + tick} x2={bx + tick} y2={by - tick} strokeWidth={0.07} />
      <text
        x={mx}
        y={my}
        dy={vertical ? 0 : -0.3}
        dx={vertical ? -0.3 : 0}
        textAnchor="middle"
        fontSize={0.8}
        fill="#3c4250"
        stroke="none"
        transform={vertical ? `rotate(-90 ${mx} ${my})` : undefined}
        style={{ fontFamily: 'var(--font-mono)' }}
      >
        {label}
      </text>
    </g>
  );
}

/** The roof from above: the parapet as two lines, the terrace inside it with its name, and the stair room's cut walls. */
function RoofSurface({ layout: { building: b }, roof }: { layout: Layout; roof: Roof }) {
  const { inner, free, stair } = roof;
  const font = Math.min(0.95, free.w / 10);
  const [cx, cy] = [free.x + free.w / 2, free.y + free.h / 2];
  return (
    <>
      <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="#e4e1d8" stroke={INK} strokeWidth={0.1} />
      <rect x={inner.x} y={inner.y} width={inner.w} height={inner.h} fill="#f5f3ec" stroke={INK} strokeWidth={0.06} />
      {stair && <rect x={stair.outer.x} y={stair.outer.y} width={stair.outer.w} height={stair.outer.h} fill={WALL_FILL} />}
      <text x={cx} y={cy - font * 0.6} textAnchor="middle" fontSize={font} fontWeight={700} letterSpacing={font * 0.06} fill={INK} style={{ fontFamily: 'var(--font-sans)' }}>
        OPEN TERRACE
        <tspan x={cx} dy={font * 1.25} fontSize={font * 0.78} fontWeight={400} letterSpacing={0} fill="#3c4250" style={{ fontFamily: 'var(--font-mono)' }}>
          {Math.round(roof.area)} sq ft
        </tspan>
        <tspan x={cx} dy={font * 1.15} fontSize={font * 0.78} fontWeight={400} letterSpacing={0} fill="#3c4250" style={{ fontFamily: 'var(--font-mono)' }}>
          Parapet {ftIn(PARAPET)} high
        </tspan>
      </text>
    </>
  );
}

interface Props {
  layout: Layout;
  floor: number;
  highlight?: string | null;
  onHover?: (id: string | null) => void;
  showFurniture?: boolean;
  selected?: string | null;
  onSelect?: (id: string | null) => void;
  /** Thumbnails skip dimensions, scale bar and north arrow. */
  compact?: boolean;
  /** While agents furnish the plan: only these pieces are drawn (`f3` = floor furniture[3], `s1` = site[1]). */
  placed?: Set<string>;
  /** Draw inside another drawing (a flat on a tower floor): no road, plot, dimensions or north arrow; fills this box. */
  embed?: { x: number; y: number; w: number; h: number };
  /** What the road band is called; a flat is entered from the corridor. */
  roadLabel?: string;
  /** Write each door's and window's mark from the list (D1, W2...) beside it. */
  marks?: boolean;
}

/** Scaled architectural plan; 1 SVG unit = 1 foot, north up. A home's `floor` one past the last is its roof. */
const PlanView = forwardRef<SVGSVGElement, Props>(function PlanView({ layout, floor, highlight, onHover, showFurniture = true, selected, onSelect, compact = false, placed, embed, roadLabel = 'ROAD', marks = false }, ref) {
  const ACCENT = useAccent();
  const { plot, building } = layout;
  const own = roadLabel === 'ROAD'; // a house with its own roof, not a flat
  const roof = own && !placed && isRoof(layout, floor) ? roofOf(layout) : null;
  const under = layout.floors[(roof?.level ?? 0) - 1]; // the storey below the roof
  const f: FloorPlan = roof
    ? {
        level: roof.level,
        rooms: under.rooms.filter((r) => r.id === roof.stair?.id).map((r) => ({ ...r, label: 'Stair Room' })),
        doors: roof.stair?.door ? [roof.stair.door] : [],
        windows: [],
        furniture: [],
        balconies: under.balconies,
      }
    : (layout.floors[floor] ?? layout.floors[0]);
  const ground = f.level === 0;
  const named = marks && own && !placed ? openingsOf(layout).marks[Math.min(floor, layout.floors.length)] : null;
  const pad = 8;
  const { W, D } = plotSize(plot);
  // A flat's balconies hang outside its own box, a home's over the plot: past the plot's edge the sheet, the measurements and the north arrow move out by their depth.
  const balconies = f.balconies ?? [];
  const out = (side: 'N' | 'S') => Math.max(0, ...layout.floors.flatMap((fl) => fl.balconies ?? []).map((x) => (side === 'N' ? -x.y : x.y + x.h - D)));
  const top = out('N');
  const bottom = out('S');
  const vb = `${-pad} ${-pad - top} ${W + pad * 2} ${D + pad * 2 + top + bottom}`;
  const road =
    plot.roadSide === 'N'
      ? { x: -pad, y: -pad + 0.5, w: W + pad * 2, h: pad - 3 }
      : plot.roadSide === 'S'
        ? { x: -pad, y: D + 2.5, w: W + pad * 2, h: pad - 3 }
        : plot.roadSide === 'W'
          ? { x: -pad + 0.5, y: -pad, w: pad - 3, h: D + pad * 2 }
          : { x: W + 2.5, y: -pad, w: pad - 3, h: D + pad * 2 };
  const tags = named
    ? [...f.doors.map((d, i) => ({ d, mark: named.doors[i], r: 0.55 })), ...f.windows.map((d, i) => ({ d, mark: named.windows[i], r: 0 }))].map(({ d, mark, r }) => {
        const [x, y] = markSpot(d);
        const w = 0.55 + mark.length * 0.42;
        return { mark, r, x: x - w / 2, y: y - 0.5, w, h: 1 };
      })
    : [];
  const vertical = plot.roadSide === 'E' || plot.roadSide === 'W';
  const scaleLen = W >= 40 ? 10 : 5;
  const interiors = new Map(f.rooms.map((r) => [r.id, interior(r, building)]));
  const shownRooms = placed ? f.rooms.filter((r) => placed.has(`r:${r.id}`)) : f.rooms;
  // dimension lines go on the sides away from the road
  const dimTop = plot.roadSide !== 'N';
  const dimLeft = plot.roadSide !== 'W';

  return (
    <svg
      ref={ref}
      viewBox={embed ? `0 0 ${W} ${D}` : vb}
      {...(embed ? { x: embed.x, y: embed.y, width: embed.w, height: embed.h, preserveAspectRatio: 'none', overflow: 'visible' } : { className: 'h-full w-full' })}
      role="img"
      aria-label={`${layout.name} ${roof ? 'roof plan' : `floor plan, ${ground ? 'ground floor' : `floor ${f.level}`}`}`}
    >
      <defs>
        <pattern id="lawn" width="0.9" height="0.9" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <rect width="0.9" height="0.9" fill="#e4efdb" />
          <line x1="0" y1="0" x2="0" y2="0.9" stroke="#b5cfa5" strokeWidth="0.12" />
        </pattern>
        <pattern id="paving" width="2" height="1" patternUnits="userSpaceOnUse">
          <rect width="2" height="1" fill="#ecebe6" />
          <path d="M0 0 H2 M0 0 V1" stroke="#d3d0c8" strokeWidth="0.05" />
        </pattern>
        <pattern id="setback" width="0.8" height="0.8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="0.8" stroke="#d8d3c7" strokeWidth="0.05" />
        </pattern>
      </defs>
      {!embed && <rect x={-pad} y={-pad - top} width={W + pad * 2} height={D + pad * 2 + top + bottom} fill={PAPER} />}

      {!embed && (
      <>
      {/* road */}
      <rect {...road} fill="#dedbd4" />
      <line
        x1={vertical ? road.x + road.w / 2 : road.x}
        y1={vertical ? road.y : road.y + road.h / 2}
        x2={vertical ? road.x + road.w / 2 : road.x + road.w}
        y2={vertical ? road.y + road.h : road.y + road.h / 2}
        stroke="#ffffff"
        strokeWidth={0.18}
        strokeDasharray="1.6 1.2"
      />
      <text
        x={road.x + road.w / 2}
        y={road.y + road.h / 2}
        dy={vertical ? 0 : -0.5}
        dx={vertical ? -0.5 : 0}
        textAnchor="middle"
        fontSize={0.9}
        letterSpacing={0.4}
        fill="#6b7080"
        transform={vertical ? `rotate(-90 ${road.x + road.w / 2} ${road.y + road.h / 2})` : undefined}
        style={{ fontFamily: 'var(--font-sans)', fontWeight: 600 }}
      >
        {roadLabel}
      </text>

      {/* plot, setbacks and site */}
      <rect x={0} y={0} width={W} height={D} fill="url(#setback)" stroke={INK} strokeWidth={0.12} strokeDasharray="1.2 0.4 0.2 0.4" />
      </>
      )}
      {ground &&
        layout.open.map((o, i) => (!placed || placed.has(`o${i}`)) && (
          <g key={i}>
            <rect x={o.x} y={o.y} width={o.w} height={o.h} fill={o.kind === 'lawn' ? 'url(#lawn)' : 'url(#paving)'} stroke="#8d927f" strokeWidth={0.05} />
          </g>
        ))}
      {ground && layout.site.map((s, i) => (!placed || placed.has(`s${i}`)) && <FurnitureSymbol key={i} f={s} />)}
      {/* Outdoor names go over the plants and cars, with a pale edge so they stay readable. */}
      {ground &&
        layout.open.map((o, i) => (!placed || placed.has(`o${i}`)) && (
          <text key={`on${i}`} x={o.x + 0.5} y={o.y + 1.1} fontSize={0.7} fontWeight={700} letterSpacing={0.05} fill="#3e4a35" pointerEvents="none" style={{ fontFamily: 'var(--font-sans)', paintOrder: 'stroke', stroke: o.kind === 'lawn' ? '#e4efdb' : '#ecebe6', strokeWidth: 0.4, strokeLinejoin: 'round' }}>
            {o.kind === 'lawn' ? 'LAWN' : 'PARKING'}
          </text>
        ))}

      {/* balconies: tiled floor, railing on the three open sides */}
      {balconies.map((x) => {
        const rail = 0.3;
        if (placed && !placed.has(`r:${x.roomId}`)) return null;
        const lying = x.side === 'N' || x.side === 'S';
        const font = Math.min(0.75, (lying ? x.h : x.w) / 4.5, (lying ? x.w : x.h) / 10);
        const cx = x.x + x.w / 2;
        const cy = x.y + x.h / 2;
        // The railing, set in by k, from the wall round the three open sides.
        const railing = (k: number) => {
          const [x0, y0, x1, y1] = [x.x + k, x.y + k, x.x + x.w - k, x.y + x.h - k];
          if (x.side === 'N') return `M${x0} ${x.y + x.h} V${y0} H${x1} V${x.y + x.h}`;
          if (x.side === 'S') return `M${x0} ${x.y} V${y1} H${x1} V${x.y}`;
          if (x.side === 'W') return `M${x.x + x.w} ${y0} H${x0} V${y1} H${x.x + x.w}`;
          return `M${x.x} ${y0} H${x1} V${y1} H${x.x}`;
        };
        return (
          <g key={`b-${x.roomId}`}>
            <rect x={x.x} y={x.y} width={x.w} height={x.h} fill="#eef0ea" />
            <path d={railing(0)} fill="none" stroke={INK} strokeWidth={0.1} />
            <path d={railing(rail)} fill="none" stroke={INK} strokeWidth={0.05} />
            <text x={cx} y={cy} transform={lying ? undefined : `rotate(-90 ${cx} ${cy})`} textAnchor="middle" fontSize={font} fontWeight={700} letterSpacing={0.05} fill={INK} pointerEvents="none" style={{ fontFamily: 'var(--font-sans)' }}>
              {roof ? 'BALCONY BELOW' : 'BALCONY'}
              <tspan x={cx} dy={font * 1.2} fontSize={font * 0.85} fontWeight={400} fill="#3c4250" style={{ fontFamily: 'var(--font-mono)' }}>
                {ftIn(lying ? x.w : x.h)} × {ftIn(lying ? x.h : x.w)}
              </tspan>
            </text>
          </g>
        );
      })}

      {/* walls as solid poche: the building is filled, then each room's clear floor is cut out */}
      {roof ? (
        <RoofSurface layout={layout} roof={roof} />
      ) : placed ? (
        // While agents build: a dashed footprint, then each room's walls appear as it is drawn.
        <>
          <rect x={building.x} y={building.y} width={building.w} height={building.h} fill="none" stroke="#9aa0ab" strokeWidth={0.08} strokeDasharray="0.6 0.4" />
          {f.rooms.filter((r) => placed.has(`r:${r.id}`)).map((r) => <rect key={`wall-${r.id}`} x={r.x} y={r.y} width={r.w} height={r.h} fill={WALL_FILL} />)}
        </>
      ) : (
        <rect x={building.x} y={building.y} width={building.w} height={building.h} fill={WALL_FILL} />
      )}
      {shownRooms.map((r) => {
        const inner = interiors.get(r.id)!;
        return (
          <rect
            key={r.id}
            x={inner.x}
            y={inner.y}
            width={inner.w}
            height={inner.h}
            fill={FLOOR[r.type] ?? FLOOR_DEFAULT}
            onMouseEnter={() => onHover?.(r.id)}
            onMouseLeave={() => onHover?.(null)}
            onClick={onSelect ? () => onSelect(r.id) : undefined}
            style={onSelect ? { cursor: 'pointer' } : undefined}
          >
            <title>{`${r.label}: ${inner.w.toFixed(1)} x ${inner.h.toFixed(1)} ft clear (${Math.round(inner.w * inner.h)} sq ft)`}</title>
          </rect>
        );
      })}

      {/* openings */}
      {f.windows.map((w, i) => (!placed || placed.has(`w${i}`)) && <WindowSymbol key={`w${i}`} w={w} />)}
      {f.doors.map((d, i) => (!placed || placed.has(`d${i}`)) && <DoorSymbol key={`d${i}`} d={d} floorFill={FLOOR_DEFAULT} />)}

      {/* stairs and furniture */}
      {shownRooms
        .filter((r) => r.type === 'staircase')
        .map((r) => (
          <StairSymbol key={r.id} r={interiors.get(r.id)!} up={!roof && (own || !r.id.includes('@'))} down={!!roof || r.id.includes('@')} />
        ))}
      {(showFurniture || placed) && f.furniture.map((item, i) => (!placed || placed.has(`f${i}`)) && <FurnitureSymbol key={i} f={item} />)}

      {roof?.stair && (
        <g pointerEvents="none">
          <rect x={roof.stair.tank.x} y={roof.stair.tank.y} width={roof.stair.tank.w} height={roof.stair.tank.h} fill="#ffffff" fillOpacity={0.8} stroke={INK} strokeWidth={0.08} strokeDasharray="0.5 0.3" />
          {['WATER', 'TANK', 'ABOVE'].map((word, i) => (
            <text key={word} x={roof.stair!.tank.x + roof.stair!.tank.w / 2} y={roof.stair!.tank.y + roof.stair!.tank.h / 2 + (i - 0.75) * 0.95} textAnchor="middle" fontSize={0.7} fontWeight={700} fill={INK} style={{ fontFamily: 'var(--font-sans)' }}>
              {word}
            </text>
          ))}
        </g>
      )}

      {/* labels and hover */}
      {shownRooms.map((r) => (
        <RoomLabel key={r.id} r={r} inner={interiors.get(r.id)!} items={[...tags, ...(roof?.stair ? [roof.stair.tank] : showFurniture ? f.furniture.filter((x) => x.roomId === r.id && x.kind !== 'decor') : [])]} />
      ))}
      {tags.map((t, i) => (
        <g key={`m${i}`} pointerEvents="none">
          <rect x={t.x} y={t.y} width={t.w} height={t.h} rx={t.r} fill="#ffffff" stroke={INK} strokeWidth={0.06} />
          <text x={t.x + t.w / 2} y={t.y + 0.74} textAnchor="middle" fontSize={0.66} fontWeight={700} fill={INK} style={{ fontFamily: 'var(--font-sans)' }}>
            {t.mark}
          </text>
        </g>
      ))}
      {highlight &&
        f.rooms
          .filter((r) => r.id === highlight)
          .map((r) => {
            const i = interiors.get(r.id)!;
            return <rect key="hl" x={i.x} y={i.y} width={i.w} height={i.h} fill={ACCENT} fillOpacity={0.08} stroke={ACCENT} strokeWidth={0.18} pointerEvents="none" />;
          })}
      {selected &&
        f.rooms
          .filter((r) => r.id === selected)
          .map((r) => {
            const i = interiors.get(r.id)!;
            return <rect key="sel" x={i.x + 0.1} y={i.y + 0.1} width={i.w - 0.2} height={i.h - 0.2} fill={ACCENT} fillOpacity={0.12} stroke={ACCENT} strokeWidth={0.28} strokeDasharray="0.8 0.4" pointerEvents="none" />;
          })}
      {ground &&
        f.doors
          .filter((d, i) => d.main && (!placed || placed.has(`d${i}`)))
          .map((d, i) => (
            <text
              key={`e${i}`}
              x={d.x + (d.orientation === 'v' ? -d.swing * 1.6 : 0)}
              y={d.y + (d.orientation === 'h' ? -d.swing * 1.6 : 0) + 0.25}
              textAnchor="middle"
              fontSize={0.65}
              fontWeight={700}
              fill={ACCENT}
              pointerEvents="none"
              style={{ fontFamily: 'var(--font-sans)', paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 0.35, strokeLinejoin: 'round' }}
            >
              ENTRY
            </text>
          ))}

      {!compact && !embed && (
      <>
      {/* dimensions */}
      <Dim
        x1={building.x}
        y1={dimTop ? building.y : building.y + building.h}
        x2={building.x + building.w}
        y2={dimTop ? building.y : building.y + building.h}
        offset={[0, dimTop ? -(building.y + 2.2 + top) : D - building.y - building.h + 2.2 + bottom]}
        label={ftIn(building.w)}
      />
      <Dim
        x1={dimLeft ? building.x : building.x + building.w}
        y1={building.y}
        x2={dimLeft ? building.x : building.x + building.w}
        y2={building.y + building.h}
        offset={[dimLeft ? -(building.x + 2.2) : W - building.x - building.w + 2.2, 0]}
        label={ftIn(building.h)}
      />
      <Dim x1={0} y1={dimTop ? 0 : D} x2={W} y2={dimTop ? 0 : D} offset={[0, dimTop ? -4.2 - top : 4.2 + bottom]} label={`PLOT ${ftIn(W)}`} />
      <Dim x1={dimLeft ? 0 : W} y1={0} x2={dimLeft ? 0 : W} y2={D} offset={[dimLeft ? -4.2 : 4.2, 0]} label={`PLOT ${ftIn(D)}`} />

      {/* north arrow */}
      <g transform={`translate(${dimLeft ? W + pad - 2.6 : -pad + 2.6} ${dimTop ? D + pad + bottom - 3.2 : -pad - top + 3.2})`}>
        <circle r={1.6} fill={PAPER} stroke={INK} strokeWidth={0.08} />
        <path d="M0 -1.35 L0.6 0.6 L0 0.15 L-0.6 0.6 Z" fill={INK} />
        <text y={-1.85} textAnchor="middle" fontSize={0.8} fontWeight={700} fill={INK} style={{ fontFamily: 'var(--font-sans)' }}>
          N
        </text>
      </g>

      {/* scale bar */}
      <g transform={`translate(${dimLeft ? W + pad - 5 - scaleLen : -pad + 5}, ${dimTop ? D + pad + bottom - 0.9 : -pad - top + 0.9})`} style={{ fontFamily: 'var(--font-mono)' }}>
        <rect width={scaleLen} height={0.3} fill={INK} />
        <rect width={scaleLen / 2} height={0.3} fill={PAPER} stroke={INK} strokeWidth={0.05} />
        <text x={0} y={-0.25} fontSize={0.6} fill="#4a5160">
          0
        </text>
        <text x={scaleLen} y={-0.25} fontSize={0.6} fill="#4a5160" textAnchor="end">
          {scaleLen} ft
        </text>
      </g>
      </>
      )}
    </svg>
  );
});

export default PlanView;
