'use client';

import type { Ref } from 'react';
import { floorsLabel } from '@/lib/project/massing';
import type { ShopBlock } from '@/lib/project/types';

const INK = '#1a1f2e';
const R = (b: { x: number; y: number; w: number; h: number }) => ({ x: b.x, y: b.y, width: b.w, height: b.h });

/** One floor of the shopping block: shops facing the road (bottom of the drawing is the road side). */
export default function ShopBlockView({ shops: sh, level, ref }: { shops: ShopBlock; level: 'ground' | 'upper'; ref?: Ref<SVGSVGElement> }) {
  const L = sh.length;
  const Dp = sh.depth;
  const pad = Math.max(6, L * 0.06);
  const fs = Math.max(0.7, Math.min(1.4, L / 70));
  const units = level === 'ground' ? sh.ground : sh.upper;
  // Drawn with the road at the bottom: flip y so shop fronts (y = 0) face it.
  const fy = (y: number, h: number) => Dp - y - h;
  return (
    <svg ref={ref} viewBox={`${-pad} ${-pad} ${L + 2 * pad} ${Dp + 2 * pad + 4}`} className="h-full w-full" style={{ fontFamily: 'var(--font-sans)' }}>
      <rect x={-pad} y={Dp + 1.2} width={L + 2 * pad} height={3} fill="#dedbd4" />
      <text x={L / 2} y={Dp + 2.7} textAnchor="middle" dominantBaseline="middle" fontSize={fs * 0.6} letterSpacing={0.3} fill="#7a7568" fontWeight={600}>
        SHOP FRONTS · CUSTOMER PARKING · MAIN ROAD
      </text>
      <rect x={0} y={0} width={L} height={Dp} fill="#fff" />
      {units.map((u, i) => {
        const anchor = 'anchor' in u && u.anchor;
        const y = fy(u.box.y, u.box.h);
        return (
          <g key={i}>
            <rect x={u.box.x} y={y} width={u.box.w} height={u.box.h} fill={anchor ? '#e7d3df' : '#f4ebf1'} stroke="#a5708f" strokeWidth={0.1} />
            {/* Shutter on the road side */}
            <line x1={u.box.x + 0.4} y1={y + u.box.h} x2={u.box.x + u.box.w - 0.4} y2={y + u.box.h} stroke={INK} strokeWidth={0.25} strokeDasharray="0.5 0.25" />
            {(() => {
              const cx = u.box.x + u.box.w / 2;
              const cy = y + u.box.h / 2;
              // Narrow shops read better with the label running along their depth.
              const tall = !anchor && u.box.w < u.box.h * 0.7;
              const along = tall ? u.box.h : u.box.w;
              const across = tall ? u.box.w : u.box.h;
              const big = Math.min(fs * (anchor ? 1 : 0.75), along / 5, across * 0.32);
              const small = Math.min(fs * 0.55, along / 7, across * 0.24);
              return (
                <g transform={tall ? `rotate(-90 ${cx} ${cy})` : undefined}>
                  <text x={cx} y={cy - small * 0.7} textAnchor="middle" dominantBaseline="middle" fontSize={big} fontWeight={700} fill={INK}>
                    {u.label}
                  </text>
                  <text x={cx} y={cy + big * 0.75} textAnchor="middle" dominantBaseline="middle" fontSize={small} fill="#4a5160">
                    {u.carpet.toLocaleString('en-IN')} sq ft
                  </text>
                </g>
              );
            })()}
          </g>
        );
      })}
      <rect x={sh.corridor.x} y={fy(sh.corridor.y, sh.corridor.h)} width={sh.corridor.w} height={sh.corridor.h} fill="#f4f2ec" />
      <text x={1} y={fy(sh.corridor.y, sh.corridor.h) + sh.corridor.h / 2} dominantBaseline="middle" fontSize={fs * 0.45} fill="#8a8f99" letterSpacing={0.2}>
        SERVICE CORRIDOR
      </text>
      {sh.core && (
        <g>
          <rect {...R({ ...sh.core, y: fy(sh.core.y, sh.core.h) })} fill="#e3e0d8" stroke={INK} strokeWidth={0.15} />
          <text x={sh.core.x + sh.core.w / 2} y={fy(sh.core.y, sh.core.h) + sh.core.h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={fs * 0.5} fontWeight={600} fill={INK}>
            STAIR · LIFT · WC
          </text>
        </g>
      )}
      <rect x={0} y={0} width={L} height={Dp} fill="none" stroke={INK} strokeWidth={0.3} />
      <g stroke="#6b7280" strokeWidth={0.06} fontSize={fs * 0.55} fill="#4a5160" style={{ fontFamily: 'var(--font-mono)' }}>
        <line x1={0} y1={-pad / 2} x2={L} y2={-pad / 2} />
        <text x={L / 2} y={-pad / 2 - 0.5} textAnchor="middle" stroke="none">
          {L.toFixed(1)} m
        </text>
      </g>
      <text x={L / 2} y={-pad * 0.82} textAnchor="middle" fontSize={fs * 0.6} fill="#4a5160">
        Shopping block · {level === 'ground' ? 'ground floor' : `upper floor (×${sh.floors - 1})`} · {floorsLabel(sh.floors, false)} · {units.length} shops on this floor · depth {Dp.toFixed(1)} m
      </text>
    </svg>
  );
}
