import type { ReactElement } from 'react';
import { CATALOG_BY_ID } from '@/lib/catalog/items';
import { DecorBody } from './decorSymbols';
import type { Door, Furniture, Rect, Window } from '@/lib/schema';
import { WALL } from '@/lib/schema';

/**
 * Architectural plan symbols. Furniture is drawn in a local frame where the
 * item's back (the side against the wall) is at the top (y = 0) and its front
 * faces +y, then rotated into place. Units are feet.
 */

export const INK = '#20242c';
const LINE = 0.055;
const FINE = 0.035;
const WHITE = '#ffffff';
const TILE = '#eef1f2';

function arcPath(cx: number, cy: number, x1: number, y1: number, x2: number, y2: number, r: number) {
  let delta = Math.atan2(y2 - cy, x2 - cx) - Math.atan2(y1 - cy, x1 - cx);
  while (delta <= -Math.PI) delta += 2 * Math.PI;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  return `M ${x1} ${y1} A ${r} ${r} 0 0 ${delta > 0 ? 1 : 0} ${x2} ${y2}`;
}

const s = { stroke: INK, strokeWidth: LINE, fill: WHITE } as const;
const thin = { stroke: INK, strokeWidth: FINE, fill: 'none' } as const;

function Bed({ w, h, pillows }: { w: number; h: number; pillows: number }) {
  const pw = (w - 0.5 - (pillows - 1) * 0.2) / pillows;
  return (
    <g>
      <rect x={0} y={0} width={w} height={h} rx={0.12} {...s} />
      <rect x={0} y={0} width={w} height={0.35} {...s} fill="#f1efe9" />
      {Array.from({ length: pillows }, (_, i) => (
        <rect key={i} x={0.25 + i * (pw + 0.2)} y={0.55} width={pw} height={1.15} rx={0.3} {...s} />
      ))}
      <rect x={0.08} y={2.05} width={w - 0.16} height={h - 2.13} rx={0.08} {...s} />
      {/* turned-down sheet */}
      <path d={`M ${0.08} ${2.65} L ${w - 0.08} ${2.65}`} {...thin} />
      <path d={`M ${w - 0.08 - Math.min(1.6, w * 0.4)} ${2.05} L ${w - 0.08} ${2.05 + Math.min(1.6, w * 0.4)}`} {...thin} />
    </g>
  );
}

function Sofa({ w, h, seats }: { w: number; h: number; seats: number }) {
  const arm = 0.7;
  const back = 0.8;
  const seatW = (w - arm * 2) / seats;
  return (
    <g>
      <rect x={0} y={0} width={w} height={h} rx={0.3} {...s} />
      <rect x={arm} y={0} width={w - arm * 2} height={back} {...s} />
      <rect x={0} y={0} width={arm} height={h} rx={0.3} {...s} />
      <rect x={w - arm} y={0} width={arm} height={h} rx={0.3} {...s} />
      {Array.from({ length: seats }, (_, i) => (
        <rect key={i} x={arm + i * seatW + 0.05} y={back + 0.05} width={seatW - 0.1} height={h - back - 0.15} rx={0.2} {...s} />
      ))}
    </g>
  );
}

function DiningTable({ w, h, seats }: { w: number; h: number; seats: number }) {
  // local w = long side
  const ends = seats >= 6 ? 1 : 0;
  const perSide = Math.max(1, (seats - ends * 2) / 2);
  const chair = 1.45;
  const tx = ends ? chair + 0.1 : 0.4;
  const tw = w - tx * 2;
  const ty = chair + 0.05;
  const th = h - ty * 2;
  const chairs: ReactElement[] = [];
  for (let i = 0; i < perSide; i++) {
    const cx = tx + (tw / perSide) * (i + 0.5) - chair / 2;
    chairs.push(<Chair key={`t${i}`} x={cx} y={ty - chair + 0.3} size={chair} rot={0} />);
    chairs.push(<Chair key={`b${i}`} x={cx} y={ty + th - 0.3} size={chair} rot={180} />);
  }
  if (ends) {
    chairs.push(<Chair key="l" x={tx - chair + 0.3} y={h / 2 - chair / 2} size={chair} rot={270} />);
    chairs.push(<Chair key="r" x={tx + tw - 0.3} y={h / 2 - chair / 2} size={chair} rot={90} />);
  }
  return (
    <g>
      {chairs}
      <rect x={tx} y={ty} width={tw} height={th} rx={0.15} {...s} />
      <rect x={tx + 0.35} y={ty + 0.35} width={tw - 0.7} height={th - 0.7} rx={0.1} {...thin} />
    </g>
  );
}

function Chair({ x, y, size, rot }: { x: number; y: number; size: number; rot: number }) {
  const c = size / 2;
  return (
    <g transform={`translate(${x + c} ${y + c}) rotate(${rot}) translate(${-c} ${-c})`}>
      <rect x={0.1} y={0.1} width={size - 0.2} height={size - 0.2} rx={0.25} {...s} />
      <path d={`M 0.2 0.35 Q ${c} -0.05 ${size - 0.2} 0.35`} {...thin} strokeWidth={LINE} />
    </g>
  );
}

function Wardrobe({ w, h }: { w: number; h: number }) {
  const doors = Math.max(2, Math.round(w / 1.8));
  return (
    <g>
      <rect x={0} y={0} width={w} height={h} {...s} />
      <line x1={0.15} y1={h / 2} x2={w - 0.15} y2={h / 2} {...thin} strokeDasharray="0.25 0.15" />
      {Array.from({ length: doors - 1 }, (_, i) => (
        <line key={i} x1={(w / doors) * (i + 1)} y1={h - 0.05} x2={(w / doors) * (i + 1)} y2={h - 0.45} {...thin} />
      ))}
      {Array.from({ length: Math.floor(w / 0.6) }, (_, i) => (
        <line key={`h${i}`} x1={0.35 + i * 0.6} y1={h / 2 - 0.45} x2={0.6 + i * 0.6} y2={h / 2 + 0.45} {...thin} />
      ))}
    </g>
  );
}

function Wc({ w, h }: { w: number; h: number }) {
  return (
    <g>
      <rect x={0.1} y={0} width={w - 0.2} height={0.6} rx={0.08} {...s} />
      <path d={`M ${0.18} ${0.65} Q ${0.1} ${h} ${w / 2} ${h - 0.05} Q ${w - 0.1} ${h} ${w - 0.18} ${0.65} Z`} {...s} />
      <ellipse cx={w / 2} cy={(0.65 + h) / 2 + 0.1} rx={w / 2 - 0.42} ry={(h - 0.65) / 2 - 0.3} {...thin} />
    </g>
  );
}

function Basin({ w, h }: { w: number; h: number }) {
  return (
    <g>
      <rect x={0} y={0} width={w} height={h} rx={0.1} {...s} />
      <ellipse cx={w / 2} cy={h / 2 + 0.1} rx={w / 2 - 0.3} ry={h / 2 - 0.3} {...thin} />
      <circle cx={w / 2} cy={0.25} r={0.08} fill={INK} />
    </g>
  );
}

function Shower({ w, h }: { w: number; h: number }) {
  return (
    <g>
      <rect x={0} y={0} width={w} height={h} {...s} fill={TILE} />
      <line x1={0} y1={0} x2={w} y2={h} {...thin} strokeOpacity={0.5} />
      <line x1={w} y1={0} x2={0} y2={h} {...thin} strokeOpacity={0.5} />
      <circle cx={w / 2} cy={h / 2} r={0.22} {...s} />
      <circle cx={0.45} cy={0.45} r={0.2} {...thin} />
    </g>
  );
}

function Counter({ w, h }: { w: number; h: number }) {
  return (
    <g>
      <rect x={0} y={0} width={w} height={h} fill="#f3f1ec" stroke={INK} strokeWidth={LINE} />
      <line x1={0} y1={h - 0.12} x2={w} y2={h - 0.12} {...thin} />
    </g>
  );
}

function KitchenSink({ w, h }: { w: number; h: number }) {
  const bw = (w - 0.6) / 2;
  return (
    <g>
      <rect x={0.15} y={0.3} width={bw} height={h - 0.6} rx={0.15} {...s} />
      <rect x={0.45 + bw} y={0.3} width={bw} height={h - 0.6} rx={0.15} {...s} />
      <circle cx={0.15 + bw / 2} cy={h / 2} r={0.08} {...thin} />
      <circle cx={0.45 + bw * 1.5} cy={h / 2} r={0.08} {...thin} />
      <circle cx={w / 2} cy={0.15} r={0.08} fill={INK} />
    </g>
  );
}

function Hob({ w, h }: { w: number; h: number }) {
  const r = Math.min(w, h) * 0.17;
  return (
    <g>
      <rect x={0.1} y={0.15} width={w - 0.2} height={h - 0.3} rx={0.08} {...s} />
      {[0.28, 0.72].flatMap((fx) =>
        [0.33, 0.68].map((fy) => (
          <g key={`${fx}${fy}`}>
            <circle cx={w * fx} cy={h * fy} r={r} {...thin} />
            <circle cx={w * fx} cy={h * fy} r={r * 0.45} {...thin} />
          </g>
        )),
      )}
    </g>
  );
}

function Car({ w, h }: { w: number; h: number }) {
  // local: width w (~5.8), length h (~13.5), front at +y
  return (
    <g>
      <rect x={0} y={0} width={w} height={h} rx={1.1} {...s} fill="#f4f4f2" />
      <path d={`M ${0.5} ${h * 0.66} Q ${w / 2} ${h * 0.62} ${w - 0.5} ${h * 0.66} L ${w - 0.75} ${h * 0.78} Q ${w / 2} ${h * 0.76} ${0.75} ${h * 0.78} Z`} {...s} fill="#e3e6ea" />
      <path d={`M ${0.6} ${h * 0.2} Q ${w / 2} ${h * 0.17} ${w - 0.6} ${h * 0.2} L ${w - 0.7} ${h * 0.28} Q ${w / 2} ${h * 0.26} ${0.7} ${h * 0.28} Z`} {...s} fill="#e3e6ea" />
      <rect x={0.75} y={h * 0.3} width={w - 1.5} height={h * 0.34} rx={0.4} {...thin} />
      <rect x={-0.25} y={h * 0.62} width={0.3} height={0.5} rx={0.1} fill={INK} />
      <rect x={w - 0.05} y={h * 0.62} width={0.3} height={0.5} rx={0.1} fill={INK} />
    </g>
  );
}

export function FurnitureSymbol({ f }: { f: Furniture }) {
  const swap = f.rot === 90 || f.rot === 270;
  const w = swap ? f.h : f.w;
  const h = swap ? f.w : f.h;
  const cx = f.x + f.w / 2;
  const cy = f.y + f.h / 2;
  let body: ReactElement | null = null;
  switch (f.kind) {
    case 'bed_king':
    case 'bed_queen':
      body = <Bed w={w} h={h} pillows={2} />;
      break;
    case 'bed_single':
      body = <Bed w={w} h={h} pillows={1} />;
      break;
    case 'nightstand':
      body = (
        <g>
          <rect width={w} height={h} {...s} />
          <circle cx={w / 2} cy={h / 2} r={w * 0.28} {...thin} />
          <line x1={w / 2 - w * 0.2} y1={h / 2} x2={w / 2 + w * 0.2} y2={h / 2} {...thin} />
          <line x1={w / 2} y1={h / 2 - w * 0.2} x2={w / 2} y2={h / 2 + w * 0.2} {...thin} />
        </g>
      );
      break;
    case 'wardrobe':
      body = <Wardrobe w={w} h={h} />;
      break;
    case 'sofa3':
      body = <Sofa w={w} h={h} seats={3} />;
      break;
    case 'sofa2':
      body = <Sofa w={w} h={h} seats={2} />;
      break;
    case 'armchair':
      body = <Sofa w={w} h={h} seats={1} />;
      break;
    case 'coffee_table':
      body = (
        <g>
          <rect width={w} height={h} rx={0.2} {...s} />
          <rect x={0.25} y={0.25} width={w - 0.5} height={h - 0.5} rx={0.12} {...thin} />
        </g>
      );
      break;
    case 'tv_unit':
      body = (
        <g>
          <rect width={w} height={h} {...s} />
          <rect x={w * 0.15} y={0.15} width={w * 0.7} height={0.3} {...s} fill={INK} />
        </g>
      );
      break;
    case 'dining_table':
      body = <DiningTable w={w} h={h} seats={f.seats ?? 4} />;
      break;
    case 'counter':
      body = <Counter w={w} h={h} />;
      break;
    case 'sink_kitchen':
      body = <KitchenSink w={w} h={h} />;
      break;
    case 'hob':
      body = <Hob w={w} h={h} />;
      break;
    case 'fridge':
      body = (
        <g>
          <rect width={w} height={h} {...s} />
          <line x1={0} y1={h - 0.3} x2={w} y2={h - 0.3} {...thin} />
          <text x={w / 2} y={h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={0.55} fill={INK} style={{ fontFamily: 'var(--font-sans)' }}>
            REF
          </text>
        </g>
      );
      break;
    case 'wc':
      body = <Wc w={w} h={h} />;
      break;
    case 'basin':
      body = <Basin w={w} h={h} />;
      break;
    case 'shower':
      body = <Shower w={w} h={h} />;
      break;
    case 'desk':
      body = (
        <g>
          <rect width={w} height={h} {...s} />
          <rect x={w * 0.3} y={0.2} width={w * 0.4} height={0.25} {...thin} />
        </g>
      );
      break;
    case 'chair':
      body = <Chair x={0} y={0} size={Math.min(w, h)} rot={0} />;
      break;
    case 'bookshelf':
    case 'shelves':
      body = (
        <g>
          <rect width={w} height={h} {...s} />
          {Array.from({ length: Math.max(1, Math.floor(w / 1.5)) }, (_, i) => (
            <line key={i} x1={(w / Math.max(1, Math.floor(w / 1.5) + 1)) * (i + 1)} y1={0} x2={(w / Math.max(1, Math.floor(w / 1.5) + 1)) * (i + 1)} y2={h} {...thin} />
          ))}
          <line x1={0} y1={h} x2={w} y2={0} {...thin} strokeOpacity={0.5} />
        </g>
      );
      break;
    case 'pooja_unit':
      body = (
        <g>
          <rect width={w} height={h} {...s} />
          <rect x={0.2} y={0.15} width={w - 0.4} height={h * 0.45} {...thin} />
          <path d={`M ${w / 2 - 0.35} ${h * 0.55} L ${w / 2} ${0.25} L ${w / 2 + 0.35} ${h * 0.55} Z`} {...thin} />
          <circle cx={w / 2} cy={h * 0.78} r={0.12} {...thin} />
        </g>
      );
      break;
    case 'washing_machine':
      body = (
        <g>
          <rect width={w} height={h} rx={0.1} {...s} />
          <circle cx={w / 2} cy={h / 2 + 0.1} r={Math.min(w, h) * 0.32} {...thin} />
          <line x1={0.2} y1={0.3} x2={w - 0.2} y2={0.3} {...thin} />
        </g>
      );
      break;
    case 'utility_sink':
      body = <Basin w={w} h={h} />;
      break;
    case 'car':
      body = <Car w={w} h={h} />;
      break;
    case 'shrub':
      body = (
        <g>
          <circle cx={w / 2} cy={h / 2} r={w / 2} fill="#cfe3c3" stroke="#5f7f52" strokeWidth={FINE} />
          <circle cx={w / 2} cy={h / 2} r={w / 5} fill="none" stroke="#5f7f52" strokeWidth={FINE} />
        </g>
      );
      break;
    case 'decor': {
      const c = CATALOG_BY_ID.get(f.item ?? '');
      if (c) body = <DecorBody shape={c.shape} tint={c.tint} w={w} h={h} />;
      break;
    }
    case 'planter':
      body = (
        <g>
          <circle cx={w / 2} cy={h / 2} r={w / 2} fill="#e8c9b4" stroke="#9a5a3a" strokeWidth={LINE} />
          <circle cx={w / 2} cy={h / 2} r={w * 0.36} fill="#cfe3c3" stroke="#5f7f52" strokeWidth={FINE} />
          {Array.from({ length: 5 }, (_, i) => {
            const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
            return <circle key={i} cx={w / 2 + Math.cos(a) * w * 0.2} cy={h / 2 + Math.sin(a) * h * 0.2} r={w * 0.08} fill="#d9667a" />;
          })}
          <circle cx={w / 2} cy={h / 2} r={w * 0.07} fill="#e7b43a" />
        </g>
      );
      break;
    case 'tree':
      body = (
        <g>
          <circle cx={w / 2} cy={h / 2} r={w / 2} fill="#c3dcb4" fillOpacity={0.8} stroke="#5f7f52" strokeWidth={LINE} strokeDasharray="0.35 0.2" />
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2;
            return <line key={i} x1={w / 2} y1={h / 2} x2={w / 2 + Math.cos(a) * w * 0.38} y2={h / 2 + Math.sin(a) * h * 0.38} stroke="#5f7f52" strokeWidth={FINE} />;
          })}
          <circle cx={w / 2} cy={h / 2} r={0.2} fill="#5f7f52" />
        </g>
      );
      break;
  }
  if (!body) return null;
  return <g transform={`translate(${cx} ${cy}) rotate(${f.rot}) translate(${-w / 2} ${-h / 2})`}>{body}</g>;
}

/** Wall opening + leaf + swing arc, drawn in plan coordinates. */
export function DoorSymbol({ d, floorFill }: { d: Door; floorFill: string }) {
  const t = d.external ? WALL.ext : WALL.int;
  const half = d.width / 2;
  const horiz = d.orientation === 'h';
  const c = horiz ? d.y : d.x; // wall line
  const a0 = (horiz ? d.x : d.y) - half;
  const a1 = (horiz ? d.x : d.y) + half;
  // wall band that gets cut
  const [b0, b1] = d.external ? (d.swing > 0 ? [c, c + t] : [c - t, c]) : [c - t / 2, c + t / 2];
  const face = d.swing > 0 ? b1 : b0; // face of the wall on the swing side
  const P = (along: number, across: number) => (horiz ? [along, across] : [across, along]) as [number, number];
  const cut = horiz ? { x: a0, y: b0 - 0.01, w: d.width, h: b1 - b0 + 0.02 } : { x: b0 - 0.01, y: a0, w: b1 - b0 + 0.02, h: d.width };
  const els: ReactElement[] = [<rect key="cut" x={cut.x} y={cut.y} width={cut.w} height={cut.h} fill={floorFill} />];
  // jamb lines
  for (const a of [a0, a1]) {
    const [x1, y1] = P(a, b0);
    const [x2, y2] = P(a, b1);
    els.push(<line key={`j${a}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={INK} strokeWidth={LINE} />);
  }
  if (d.kind === 'sliding') {
    // Two glass panels, each on its own track, overlapping in the middle.
    const third = (b1 - b0) / 3;
    for (const [from, to, at] of [[a0, a0 + half + 0.2, b0 + third], [a1 - half - 0.2, a1, b0 + 2 * third]]) {
      const [x1, y1] = P(from, at);
      const [x2, y2] = P(to, at);
      els.push(<line key={`p${at}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={INK} strokeWidth={LINE * 1.6} />);
    }
  } else if (d.kind === 'opening') {
    const [x1, y1] = P(a0, c);
    const [x2, y2] = P(a1, c);
    els.push(<line key="arch" x1={x1} y1={y1} x2={x2} y2={y2} stroke={INK} strokeWidth={FINE} strokeDasharray="0.3 0.2" />);
  } else {
    const leaves: [number, number][] = d.kind === 'double' ? [[a0, half], [a1, -half]] : d.hinge === 'start' ? [[a0, d.width]] : [[a1, -d.width]];
    for (const [hingeAt, len] of leaves) {
      const r = Math.abs(len);
      const [hx, hy] = P(hingeAt, face);
      const [tx, ty] = P(hingeAt, face + d.swing * r);
      const [ex, ey] = P(hingeAt + len, face);
      els.push(<line key={`l${hingeAt}`} x1={hx} y1={hy} x2={tx} y2={ty} stroke={INK} strokeWidth={LINE * 1.6} />);
      els.push(<path key={`a${hingeAt}`} d={arcPath(hx, hy, tx, ty, ex, ey, r)} fill="none" stroke={INK} strokeWidth={FINE} strokeDasharray={d.main ? undefined : undefined} />);
    }
  }
  return <g>{els}</g>;
}

/** Window in an external wall: cut + three glazing lines (ventilator: high-level, two lines). */
export function WindowSymbol({ w }: { w: Window }) {
  const t = WALL.ext;
  const horiz = w.orientation === 'h';
  const c = horiz ? w.y : w.x;
  const a0 = (horiz ? w.x : w.y) - w.width / 2;
  const a1 = a0 + w.width;
  const inward = -w.outward;
  const b0 = Math.min(c, c + inward * t);
  const b1 = Math.max(c, c + inward * t);
  const lines = w.kind === 'window' ? [b0 + 0.02, (b0 + b1) / 2 - 0.06, (b0 + b1) / 2 + 0.06, b1 - 0.02] : [b0 + 0.02, (b0 + b1) / 2, b1 - 0.02];
  const rect: Rect = horiz ? { x: a0, y: b0, w: w.width, h: b1 - b0 } : { x: b0, y: a0, w: b1 - b0, h: w.width };
  return (
    <g>
      <rect x={rect.x} y={rect.y} width={rect.w} height={rect.h} fill={WHITE} stroke={INK} strokeWidth={FINE} />
      {lines.map((l, i) =>
        horiz ? (
          <line key={i} x1={a0} y1={l} x2={a1} y2={l} stroke={INK} strokeWidth={i === 0 || i === lines.length - 1 ? FINE : LINE} />
        ) : (
          <line key={i} x1={l} y1={a0} x2={l} y2={a1} stroke={INK} strokeWidth={i === 0 || i === lines.length - 1 ? FINE : LINE} />
        ),
      )}
    </g>
  );
}

/** Dog-leg staircase: two flights with a mid-landing, treads at 10", UP/DN arrow. */
export function StairSymbol({ r, up = true, down = false }: { r: Rect; up?: boolean; down?: boolean }) {
  const horiz = r.w >= r.h; // flights run along the long axis
  const L = horiz ? r.w : r.h;
  const S = horiz ? r.h : r.w;
  const landing = Math.min(S / 2 + 0.2, L * 0.35);
  const flightLen = L - landing;
  const tread = 0.85;
  const n = Math.max(3, Math.floor(flightLen / tread));
  const P = (along: number, across: number): [number, number] => (horiz ? [r.x + along, r.y + across] : [r.x + across, r.y + along]);
  const els: ReactElement[] = [];
  for (let i = 1; i <= n; i++) {
    const a = (flightLen / n) * i;
    const [x1, y1] = P(a, 0);
    const [x2, y2] = P(a, S);
    els.push(<line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={INK} strokeWidth={FINE} />);
  }
  // central wall between flights
  const [m1x, m1y] = P(0, S / 2);
  const [m2x, m2y] = P(flightLen, S / 2);
  els.push(<line key="mid" x1={m1x} y1={m1y} x2={m2x} y2={m2y} stroke={INK} strokeWidth={0.2} />);
  // walking line with arrow: up flight 1, across landing, down flight 2
  const q = S / 4;
  // (where the stair ends, the other way: down from the last step).
  const [from, to] = up ? [q, S - q] : [S - q, q];
  const pts = [P(0.4, from), P(flightLen + landing / 2, from), P(flightLen + landing / 2, to), P(0.9, to)];
  const d = `M ${pts.map((p) => p.join(' ')).join(' L ')}`;
  els.push(<path key="walk" d={d} fill="none" stroke={INK} strokeWidth={FINE} />);
  const [ax, ay] = pts[3];
  const [bx, by] = P(1.5, to);
  const ang = Math.atan2(ay - by, ax - bx);
  const ah = 0.45;
  els.push(
    <path
      key="head"
      d={`M ${ax} ${ay} L ${ax - ah * Math.cos(ang - 0.45)} ${ay - ah * Math.sin(ang - 0.45)} M ${ax} ${ay} L ${ax - ah * Math.cos(ang + 0.45)} ${ay - ah * Math.sin(ang + 0.45)}`}
      stroke={INK}
      strokeWidth={LINE}
      fill="none"
    />,
  );
  // break line across the first flight (cut plane); a stair that only goes down is seen whole
  const [c1x, c1y] = P(flightLen * 0.55, -0.01);
  const [c2x, c2y] = P(flightLen * 0.4, S / 2);
  if (up) els.push(<line key="break" x1={c1x} y1={c1y} x2={c2x} y2={c2y} stroke={INK} strokeWidth={LINE} />);
  const label = (text: string, across: number) => {
    const [tx, ty] = P(0.5, across);
    els.push(
      <text key={text} x={tx} y={ty} dx={horiz ? 0.2 : 0.3} dy={horiz ? -0.35 : 0} fontSize={0.6} fontWeight={700} fill={INK} style={{ fontFamily: 'var(--font-sans)' }}>
        {text}
      </text>,
    );
  };
  if (up) label('UP', q);
  if (down) label('DN', S - q);
  return <g>{els}</g>;
}
