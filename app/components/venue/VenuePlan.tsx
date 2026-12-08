'use client';

import { useAccent } from '../mode/ModeToggle';
import type { VenueLayout, VenueZone } from '@/lib/venue/layout';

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

function Label({ z, fontScale, sqft }: { z: VenueZone; fontScale: number; sqft?: number }) {
  const w = z.w * S;
  const h = z.h * S;
  const short = Math.min(w, h);
  if (short < 16) return null;
  const vertical = h > w * 1.8 && w < 70;
  const fs = Math.max(8, Math.min(13, short / 3.2)) * fontScale;
  const name = z.label;
  const fits = name.length * fs * 0.55 < (vertical ? h : w) - 6;
  const text = fits ? name : name.split(' ')[0];
  const cx = z.x * S + w / 2;
  const cy = z.y * S + h / 2;
  const sq = Math.round(sqft ?? z.w * z.h);
  const showArea = (vertical ? w : h) > fs * 2.6 && sq >= 20;
  return (
    <g transform={vertical ? `rotate(-90 ${cx} ${cy})` : undefined} pointerEvents="none">
      <text x={cx} y={showArea ? cy - fs * 0.15 : cy + fs * 0.35} textAnchor="middle" fontSize={fs} fill="#1d2a24" fontWeight={500}>
        {text}
      </text>
      {showArea && (
        <text x={cx} y={cy + fs * 1.05} textAnchor="middle" fontSize={fs * 0.8} fill="#5b6a62" fontFamily="ui-monospace, monospace">
          {sq} sq ft
        </text>
      )}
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

/** The 2D plan of a venue: site, zones by group, doors, and the food and dish routes. */
export default function VenuePlan({ layout, guestSide, showFlow = true, roadLabel }: { layout: VenueLayout; guestSide: 'N' | 'E' | 'S' | 'W'; showFlow?: boolean; roadLabel?: string }) {
  const accent = useAccent();
  const { W, D } = layout.plot;
  const B = layout.building;
  const vw = W * S + PAD * 2;
  const vh = D * S + PAD * 2 + 22;
  const fontScale = Math.max(0.85, Math.min(1.4, Math.max(W, D) / 60));
  // The dining room may be several pieces of floor around the entrance and the kitchen: draw and label it as one room.
  const diningTotal = layout.zones.filter((z) => z.zone === 'dining').reduce((s, z) => s + z.w * z.h, 0);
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
        {/* Zones */}
        {[...layout.zones].sort((a, b) => Number(b.zone === 'dining') - Number(a.zone === 'dining')).map((z) => (
          <rect key={z.id} x={z.x * S} y={z.y * S} width={z.w * S} height={z.h * S} fill={z.outside ? (SITE_FILL[z.zone] ?? FILL.site) : FILL[z.group]} stroke={z.outside ? '#c6ccc6' : z.zone === 'dining' ? FILL.front : '#7d8a82'} strokeWidth={z.outside ? 1 : 1.2}>
            <title>{`${z.label}: ${Math.round(z.w * z.h)} sq ft (${z.w} × ${z.h} ft)`}</title>
          </rect>
        ))}
        {/* Building outline */}
        <rect x={B.x * S} y={B.y * S} width={B.w * S} height={B.h * S} fill="none" stroke="#1d2a24" strokeWidth={4} />
        {/* Doors: gaps in the outline */}
        {layout.doors.map((d) => {
          const along = d.edge === 'top' || d.edge === 'bottom';
          const len = d.width * S;
          const x = along ? d.x * S - len / 2 : d.x * S - 4;
          const y = along ? d.y * S - 4 : d.y * S - len / 2;
          const color = d.kind === 'guest' ? '#e0962a' : '#6b7a72';
          const lx = d.edge === 'left' ? d.x * S - 8 : d.edge === 'right' ? d.x * S + 8 : d.x * S;
          const ly = d.edge === 'top' ? d.y * S - 9 : d.edge === 'bottom' ? d.y * S + 16 : d.y * S + 4;
          return (
            <g key={d.kind}>
              <rect x={x} y={y} width={along ? len : 8} height={along ? 8 : len} fill="#fbfbf8" />
              <rect x={x} y={y + (along ? 2.5 : 0)} width={along ? len : 3} height={along ? 3 : len} fill={color} transform={along ? undefined : `translate(${2.5} 0)`} />
              <text x={lx} y={ly} textAnchor={d.edge === 'left' ? 'end' : d.edge === 'right' ? 'start' : 'middle'} fontSize={10 * fontScale} fontWeight={600} fill={color}>
                {d.kind === 'guest' ? 'Guests' : 'Service'}
              </text>
            </g>
          );
        })}
        {/* Labels on top */}
        {layout.zones.filter((z) => z.zone !== 'dining' || z.id === 'dining').map((z) => (
          <Label key={z.id} z={z} fontScale={fontScale} sqft={z.id === 'dining' ? diningTotal : undefined} />
        ))}
        {/* Routes */}
        {showFlow && <Arrowed id="food-route" pts={layout.foodRoute} color={accent} dash="0" />}
        {showFlow && <Arrowed id="dish-route" pts={layout.dishRoute} color="#8a6d3b" dash="5 5" />}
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
