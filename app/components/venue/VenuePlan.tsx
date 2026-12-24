'use client';

import type React from 'react';
import { useAccent } from '../mode/ModeToggle';
import type { VenueLayout, VenueZone } from '@/lib/venue/layout';
import { chairRects, type Furnished, type PlacedItem } from '@/lib/venue/furnish';
type Rect = { x: number; y: number; w: number; h: number };

const S = 10; // px per ft
const PAD = 26; // px around the plot

const FILL: Record<VenueZone['group'], string> = {
  front: '#e6efe9',
  kitchen: '#fbe9c8',
  back: '#e3e6e3',
  site: '#f1f2ee',
};
const SITE_FILL: Partial<Record<VenueZone['zone'], string>> = {
  parking: 'url(#venue-hatch)',
  outdoor_seating: '#e2eedd',
  drop_off: '#ecede8',
  service_yard: '#e7e8e4',
  gas_bank: '#f6dcc0',
};
const NORTH_ANGLE = { N: 0, S: 180, E: -90, W: 90 } as const;

/** Where a room's name can sit without covering its furniture: the free spot nearest the middle. */
function freeSpot(z: VenueZone, boxW: number, boxH: number, things: Rect[]): { x: number; y: number } | null {
  const mid = { x: z.x + z.w / 2, y: z.y + z.h / 2 };
  if (!things.length) return mid;
  const hits = (x: number, y: number) => things.some((t) => x - boxW / 2 < t.x + t.w && x + boxW / 2 > t.x && y - boxH / 2 < t.y + t.h && y + boxH / 2 > t.y);
  let best: { x: number; y: number; d: number } | null = null;
  const n = 12;
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++) {
      const x = z.x + boxW / 2 + ((z.w - boxW) * i) / n;
      const y = z.y + boxH / 2 + ((z.h - boxH) * j) / n;
      if (z.w < boxW || z.h < boxH || hits(x, y)) continue;
      const d = (x - mid.x) ** 2 + (y - mid.y) ** 2;
      if (!best || d < best.d) best = { x, y, d };
    }
  return best;
}

function Label({ z, fontScale, sqft, things = [] }: { z: VenueZone; fontScale: number; sqft?: number; things?: Rect[] }) {
  const w = z.w * S;
  const h = z.h * S;
  const short = Math.min(w, h);
  if (short < 16) return null;
  const vertical = h > w * 1.8 && w < 70;
  const fs0 = Math.max(8, Math.min(13, short / 3.2)) * fontScale;
  const name = z.label;
  const fits = name.length * fs0 * 0.55 < (vertical ? h : w) - 6;
  const text0 = fits ? name : name.split(' ')[0];
  const sq = Math.round(sqft ?? z.w * z.h);
  const mid = { x: z.x + z.w / 2, y: z.y + z.h / 2 };
  // In a furnished room, move the name off the tables (only for labels laid flat); if the name and
  // area do not fit beside the furniture, try the name alone.
  const withArea = (vertical ? w : h) > fs0 * 2.6 && sq >= 20;
  const spotArea = vertical || !things.length ? mid : withArea ? freeSpot(z, (Math.max(text0.length, 9) * fs0 * 0.55 + 6) / S, (fs0 * 2.3) / S, things) : null;
  // Name alone: as set, then its first word, then smaller, until it clears the furniture.
  const tries: [string, number][] = [[text0, fs0], [name.split(' ')[0], fs0], [text0, fs0 * 0.75], [name.split(' ')[0], fs0 * 0.75]];
  let fs = fs0;
  let text = text0;
  let spot = spotArea;
  for (const [t, f] of spotArea ? [] : tries) {
    spot = freeSpot(z, (t.length * f * 0.55 + 4) / S, (f * 1.1) / S, things);
    if (spot) {
      [text, fs] = [t, f];
      break;
    }
  }
  spot ??= mid;
  // Never wider than its room, so neighbouring names do not run together.
  fs = Math.min(fs, Math.max(5, ((vertical ? h : w) - 4) / (text.length * 0.56)));
  const showArea = withArea && !!spotArea;
  const cx = spot.x * S;
  const cy = spot.y * S;
  return (
    <g transform={vertical ? `rotate(-90 ${cx} ${cy})` : undefined} pointerEvents="none">
      <text x={cx} y={showArea ? cy - fs * 0.15 : cy + fs * 0.35} textAnchor="middle" fontSize={fs} fill="#1d2a24" fontWeight={500} stroke="#fbfbf8" strokeWidth={3} strokeOpacity={0.85} paintOrder="stroke">
        {text}
      </text>
      {showArea && (
        <text x={cx} y={cy + fs * 1.05} textAnchor="middle" fontSize={fs * 0.8} fill="#5b6a62" fontFamily="ui-monospace, monospace" stroke="#fbfbf8" strokeWidth={3} strokeOpacity={0.85} paintOrder="stroke">
          {sq} sq ft
        </text>
      )}
    </g>
  );
}

/** Chairs around a table top (the same chairs the 3D view draws). */
function Chairs({ it }: { it: PlacedItem }) {
  return (
    <>
      {chairRects(it).map((c, i) => (
        <rect key={i} x={c.x * S} y={c.y * S} width={c.w * S} height={c.h * S} rx={2.5} fill="#fff" stroke="#9c8a69" strokeWidth={0.9} />
      ))}
    </>
  );
}

/** Equipment, hoods, tables, stools and parking bays. */
function Furniture({ f, fontScale, floor }: { f: Furnished; fontScale: number; floor: 0 | 1 }) {
  return (
    <g pointerEvents="visiblePainted">
      {f.items.filter((it) => (it.floor ?? 0) === floor).map((it) => {
        const tip = <title>{`${it.name}${it.seats ? ` · ${it.seats} seat${it.seats > 1 ? 's' : ''}` : ''} (${it.w} × ${it.h} ft)`}</title>;
        if (it.kind === 'car')
          return (
            <g key={it.id}>
              <rect x={it.x * S} y={it.y * S} width={it.w * S} height={it.h * S} fill="none" stroke="#fff" strokeWidth={1.6} />
              <rect x={(it.x + it.w * 0.18) * S} y={(it.y + it.h * 0.14) * S} width={it.w * 0.64 * S} height={it.h * 0.72 * S} rx={it.w * 0.18 * S} fill="#cdd5cf" stroke="#8d988f" strokeWidth={0.8}>
                {tip}
              </rect>
            </g>
          );
        if (it.kind === 'bike')
          return (
            <rect key={it.id} x={(it.x + 0.15) * S} y={(it.y + 0.15) * S} width={(it.w - 0.3) * S} height={(it.h - 0.3) * S} rx={3} fill="#dfe5e0" stroke="#8d988f" strokeWidth={0.8}>
              {tip}
            </rect>
          );
        if (it.kind === 'stool')
          return (
            <circle key={it.id} cx={(it.x + it.w / 2) * S} cy={(it.y + it.h / 2) * S} r={(it.w / 2) * S} fill="#fff" stroke="#9c8a69" strokeWidth={0.9}>
              {tip}
            </circle>
          );
        if (it.kind === 'table' && it.top)
          return (
            <g key={it.id}>
              <Chairs it={it} />
              <rect x={it.top.x * S} y={it.top.y * S} width={it.top.w * S} height={it.top.h * S} rx={2} fill="#efe4cf" stroke={it.accessible ? '#2f6fb5' : '#9c8a69'} strokeWidth={it.accessible ? 1.6 : 1}>
                {tip}
              </rect>
              {it.accessible && (
                <text x={(it.top.x + it.top.w / 2) * S} y={(it.top.y + it.top.h / 2) * S + 4} textAnchor="middle" fontSize={11} fill="#2f6fb5" pointerEvents="none">
                  ♿
                </text>
              )}
            </g>
          );
        // Equipment: cooking items warm, refrigeration cool, the rest steel.
        const cooking = it.hood;
        const cold = /fridge|freezer|chiller|walk-in|cooler|ice/i.test(it.name);
        const big = it.w * S > 34 && it.h * S > 16;
        return (
          <g key={it.id}>
            <rect x={it.x * S} y={it.y * S} width={it.w * S} height={it.h * S} fill={cooking ? '#f4c98f' : cold ? '#d8e7ee' : '#f7f7f4'} stroke={cooking ? '#a4621c' : cold ? '#5f8798' : '#7d8a82'} strokeWidth={0.9}>
              {tip}
            </rect>
            {big && (
              <text x={(it.x + it.w / 2) * S} y={(it.y + it.h / 2) * S + 3} textAnchor="middle" fontSize={7.5 * fontScale} fill="#45524b" pointerEvents="none">
                {it.name.split(/[,(]/)[0].slice(0, Math.floor((it.w * S) / (4.3 * fontScale)))}
              </text>
            )}
          </g>
        );
      })}
      {/* Hoods hang overhead: dashed. */}
      {floor === 0 && f.hoods.map((h, i) => (
        <rect key={`hood-${i}`} x={h.x * S} y={h.y * S} width={h.w * S} height={h.h * S} fill="none" stroke="#a4621c" strokeWidth={1.4} strokeDasharray="5 3" pointerEvents="none" />
      ))}
    </g>
  );
}

function Arrowed({ pts, color, dash, id }: { pts: [number, number][]; color: string; dash: string; id: string }) {
  if (pts.length < 2) return null;
  return (
    <g>
      <defs>
        <marker id={id} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill={color} />
        </marker>
      </defs>
      <polyline points={pts.map(([x, y]) => `${x * S},${y * S}`).join(' ')} fill="none" stroke={color} strokeWidth={2.2} strokeDasharray={dash} strokeLinecap="round" strokeLinejoin="round" markerEnd={`url(#${id})`} markerMid={`url(#${id})`} opacity={0.9} />
      {pts.map(([x, y], i) => (
        <circle key={i} cx={x * S} cy={y * S} r={i === 0 ? 4 : 2.5} fill={color} />
      ))}
    </g>
  );
}

/** Drawn as one open room: the dining room's pieces and the stair's landing. */
const open = (z: VenueZone) => z.zone === 'dining' || z.zone === 'landing';

/** Stair treads, so the stair reads as a stair on both floors. */
function Treads({ z }: { z: VenueZone }) {
  const alongX = z.w >= z.h;
  const n = Math.max(3, Math.floor((alongX ? z.w : z.h) / 1));
  const lines: React.ReactElement[] = [];
  for (let i = 1; i < n; i++) {
    const t = ((alongX ? z.w : z.h) * i) / n;
    lines.push(alongX ? <line key={i} x1={(z.x + t) * S} y1={z.y * S} x2={(z.x + t) * S} y2={(z.y + z.h) * S} /> : <line key={i} x1={z.x * S} y1={(z.y + t) * S} x2={(z.x + z.w) * S} y2={(z.y + t) * S} />);
  }
  return (
    <g stroke="#9aa39d" strokeWidth={0.8} pointerEvents="none">
      {lines}
    </g>
  );
}

/** The 2D plan of a venue: site, zones by group, doors, and the food and dish routes. `floor` 1 shows the upper floor over a faint ground floor. */
export default function VenuePlan({ layout, guestSide, showFlow = true, roadLabel, furnished, showItems = true, floor = 0 }: { layout: VenueLayout; guestSide: 'N' | 'E' | 'S' | 'W'; showFlow?: boolean; roadLabel?: string; furnished?: Furnished | null; showItems?: boolean; floor?: 0 | 1 }) {
  const accent = useAccent();
  const { W, D } = layout.plot;
  const B = layout.building;
  const vw = W * S + PAD * 2;
  const vh = D * S + PAD * 2 + 22;
  const fontScale = Math.max(0.85, Math.min(1.4, Math.max(W, D) / 60));
  // The dining room may be several pieces of floor around the entrance and the kitchen: draw and label it as one room.
  const up = floor === 1 && !!layout.upper;
  const here = layout.zones.filter((z) => (z.floor ?? 0) === (up ? 1 : 0));
  const below = up ? layout.zones.filter((z) => !z.floor) : [];
  const diningTotal = here.filter((z) => z.zone === 'dining').reduce((s, z) => s + z.w * z.h, 0);
  const mainDining = here.find((z) => z.zone === 'dining')?.id;
  const U = up ? layout.upper!.rect : null;
  const side = { N: 'north', E: 'east', S: 'south', W: 'west' }[guestSide];

  return (
    <svg viewBox={`0 0 ${vw} ${vh}`} className="h-auto w-full" role="img" aria-label="Floor plan of the venue">
      <defs>
        <pattern id="venue-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="8" height="8" fill="#eef0ec" />
          <line x1="0" y1="0" x2="0" y2="8" stroke="#cfd5cf" strokeWidth="2" />
        </pattern>
      </defs>
      {/* The road */}
      <rect x={0} y={0} width={vw} height={22} fill="#2b3530" />
      <line x1={0} y1={11} x2={vw} y2={11} stroke="#f0b44c" strokeWidth={1.2} strokeDasharray="10 8" />
      <text x={vw / 2} y={15} textAnchor="middle" fontSize={10} fill="#e9eee9" letterSpacing={2}>
        {(roadLabel ?? `ROAD · ${side}`).toUpperCase()}
      </text>

      <g transform={`translate(${PAD} ${PAD + 22})`}>
        {/* Plot */}
        <rect x={0} y={0} width={W * S} height={D * S} fill="#fbfbf8" stroke="#9aa39d" strokeWidth={1.2} strokeDasharray="6 4" />
        {/* The ground floor, faint, under the upper floor */}
        {below.map((z) => (
          <rect key={`below-${z.id}`} x={z.x * S} y={z.y * S} width={z.w * S} height={z.h * S} fill={z.outside ? '#f4f5f2' : '#eef0ec'} stroke="#d5dad5" strokeWidth={0.8} />
        ))}
        {/* Zones */}
        {[...here].sort((a, b) => Number(open(b)) - Number(open(a))).map((z) => (
          <rect key={z.id} x={z.x * S} y={z.y * S} width={z.w * S} height={z.h * S} fill={z.outside ? (SITE_FILL[z.zone] ?? FILL.site) : FILL[z.group]} stroke={z.outside ? '#c6ccc6' : open(z) ? FILL.front : '#7d8a82'} strokeWidth={z.outside ? 1 : 1.2}>
            <title>{`${z.label}: ${Math.round(z.w * z.h)} sq ft (${z.w} × ${z.h} ft)`}</title>
          </rect>
        ))}
        {here.filter((z) => z.zone === 'stair' || z.zone === 'fire_stair').map((z) => (
          <Treads key={`treads-${z.id}`} z={z} />
        ))}
        {/* Building outline; on the upper floor, a mezzanine's open edges have a railing (dashed). */}
        <rect x={B.x * S} y={B.y * S} width={B.w * S} height={B.h * S} fill="none" stroke={up ? '#9aa39d' : '#1d2a24'} strokeWidth={up ? 1.5 : 4} />
        {U && <rect x={U.x * S} y={U.y * S} width={U.w * S} height={U.h * S} fill="none" stroke="#1d2a24" strokeWidth={layout.upper!.kind === 'mezzanine' ? 2 : 4} strokeDasharray={layout.upper!.kind === 'mezzanine' ? '7 4' : undefined} />}
        {/* Doors: gaps in the outline */}
        {!up && layout.doors.map((d) => {
          const along = d.edge === 'top' || d.edge === 'bottom';
          const len = d.width * S;
          const x = along ? d.x * S - len / 2 : d.x * S - 4;
          const y = along ? d.y * S - 4 : d.y * S - len / 2;
          const color = d.kind === 'guest' ? '#e0962a' : d.kind === 'exit' ? '#c2452d' : '#6b7a72';
          const lx = d.edge === 'left' ? d.x * S - 8 : d.edge === 'right' ? d.x * S + 8 : d.x * S;
          const ly = d.edge === 'top' ? d.y * S - 9 : d.edge === 'bottom' ? d.y * S + 16 : d.y * S + 4;
          return (
            <g key={d.kind}>
              <rect x={x} y={y} width={along ? len : 8} height={along ? 8 : len} fill="#fbfbf8" />
              <rect x={x} y={y + (along ? 2.5 : 0)} width={along ? len : 3} height={along ? 3 : len} fill={color} transform={along ? undefined : `translate(${2.5} 0)`} />
              <text x={lx} y={ly} textAnchor={d.edge === 'left' ? 'end' : d.edge === 'right' ? 'start' : 'middle'} fontSize={10 * fontScale} fontWeight={600} fill={color}>
                {d.kind === 'guest' ? 'Guests' : d.kind === 'exit' ? 'Fire exit' : 'Service'}
              </text>
            </g>
          );
        })}
        {furnished && showItems && <Furniture f={furnished} fontScale={fontScale} floor={up ? 1 : 0} />}
        {/* Labels on top */}
        {here.filter((z) => !open(z) || z.id === mainDining).map((z) => (
          <Label key={z.id} z={z} fontScale={fontScale} sqft={z.id === mainDining ? diningTotal : undefined} things={furnished && showItems ? furnished.items.filter((it) => (it.floor ?? 0) === (up ? 1 : 0) && it.kind !== 'car' && it.kind !== 'bike').flatMap((it): Rect[] => (it.kind === 'table' && it.top ? [it.top, ...chairRects(it)] : [it])) : []} />
        ))}
        {/* Routes */}
        {showFlow && !up && <Arrowed id="food-route" pts={layout.foodRoute} color={accent} dash="0" />}
        {showFlow && !up && <Arrowed id="dish-route" pts={layout.dishRoute} color="#8a6d3b" dash="5 5" />}
        {/* North arrow */}
        <g transform={`translate(${W * S - 14} ${D * S - 18}) rotate(${NORTH_ANGLE[guestSide]})`}>
          <circle r={11} fill="#fff" stroke="#9aa39d" />
          <path d="M0 -8 L4 4 L0 1 L-4 4 Z" fill="#1d2a24" />
          <text y={-12} textAnchor="middle" fontSize={8} fill="#1d2a24" transform="translate(0 -1)">
            N
          </text>
        </g>
      </g>
    </svg>
  );
}
