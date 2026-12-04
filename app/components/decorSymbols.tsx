import type { ReactElement } from 'react';
import type { Shape } from '@/lib/catalog/items';

const INK = '#2a2e37';
const LEAF = '#5f7f52';
const L = 0.05;
const F = 0.03;

/** Plan symbol for a catalog item, drawn in a w x h box at the origin (front of the item faces +y). */
export function DecorBody({ shape, tint, w, h }: { shape: Shape; tint: string; w: number; h: number }): ReactElement {
  const r = Math.min(w, h) / 2;
  const cx = w / 2;
  const cy = h / 2;
  const s = { stroke: INK, strokeWidth: L, fill: tint };
  const t = { stroke: INK, strokeWidth: F, fill: 'none' };
  switch (shape) {
    case 'pot':
      return (
        <g>
          <circle cx={cx} cy={cy} r={r} {...s} />
          <circle cx={cx} cy={cy} r={r * 0.7} fill="#c3dcb4" stroke={LEAF} strokeWidth={F} />
          {[0, 1, 2, 3, 4].map((i) => {
            const a = (i / 5) * Math.PI * 2;
            return <ellipse key={i} cx={cx + Math.cos(a) * r * 0.35} cy={cy + Math.sin(a) * r * 0.35} rx={r * 0.28} ry={r * 0.14} transform={`rotate(${(a * 180) / Math.PI} ${cx + Math.cos(a) * r * 0.35} ${cy + Math.sin(a) * r * 0.35})`} fill="#a9c98f" stroke={LEAF} strokeWidth={F} />;
          })}
        </g>
      );
    case 'plant':
      return (
        <g>
          <circle cx={cx} cy={cy} r={r * 0.45} {...s} fill="#e8c9b4" />
          {Array.from({ length: 7 }, (_, i) => {
            const a = (i / 7) * Math.PI * 2 + 0.3;
            const lx = cx + Math.cos(a) * r * 0.55;
            const ly = cy + Math.sin(a) * r * 0.55;
            return <ellipse key={i} cx={lx} cy={ly} rx={r * 0.45} ry={r * 0.22} transform={`rotate(${(a * 180) / Math.PI} ${lx} ${ly})`} fill={tint} stroke={LEAF} strokeWidth={F} />;
          })}
        </g>
      );
    case 'vase':
      return (
        <g>
          <circle cx={cx} cy={cy} r={r * 0.8} {...s} />
          <circle cx={cx} cy={cy} r={r * 0.35} {...t} />
          {[0, 1, 2].map((i) => (
            <circle key={i} cx={cx + Math.cos(i * 2.1) * r * 0.35} cy={cy + Math.sin(i * 2.1) * r * 0.35} r={r * 0.18} fill="#d9667a" />
          ))}
        </g>
      );
    case 'bowl':
      return (
        <g>
          <ellipse cx={cx} cy={cy} rx={w / 2} ry={h / 2} {...s} />
          <ellipse cx={cx} cy={cy} rx={w * 0.3} ry={h * 0.3} {...t} />
        </g>
      );
    case 'rug':
      return (
        <g>
          <rect width={w} height={h} fill={tint} stroke="#b9a58f" strokeWidth={F} />
          <rect x={0.25} y={0.25} width={Math.max(0, w - 0.5)} height={Math.max(0, h - 0.5)} fill="none" stroke="#b9a58f" strokeWidth={F} strokeDasharray="0.25 0.15" />
        </g>
      );
    case 'rug_round':
      return (
        <g>
          <circle cx={cx} cy={cy} r={r} fill={tint} stroke="#b9a58f" strokeWidth={F} />
          <circle cx={cx} cy={cy} r={r * 0.8} fill="none" stroke="#b9a58f" strokeWidth={F} strokeDasharray="0.25 0.15" />
        </g>
      );
    case 'lamp':
      return (
        <g>
          <circle cx={cx} cy={cy} r={r} {...s} />
          <line x1={cx - r} y1={cy} x2={cx + r} y2={cy} {...t} />
          <line x1={cx} y1={cy - r} x2={cx} y2={cy + r} {...t} />
          <circle cx={cx} cy={cy} r={r * 0.25} fill={INK} />
        </g>
      );
    case 'lantern':
      return (
        <g>
          <rect width={w} height={h} {...s} />
          <circle cx={cx} cy={cy} r={r * 0.5} fill="#f6d97a" stroke={INK} strokeWidth={F} />
        </g>
      );
    case 'side_table':
      return (
        <g>
          <rect width={w} height={h} rx={0.1} {...s} />
          <circle cx={cx} cy={cy} r={r * 0.45} {...t} />
        </g>
      );
    case 'round_table':
      return (
        <g>
          <circle cx={cx} cy={cy} r={r} {...s} />
          <circle cx={cx} cy={cy} r={r * 0.15} {...t} />
        </g>
      );
    case 'cabinet':
      return (
        <g>
          <rect width={w} height={h} {...s} />
          <line x1={cx} y1={0} x2={cx} y2={h} {...t} />
          <line x1={0} y1={h - 0.12} x2={w} y2={h - 0.12} {...t} />
        </g>
      );
    case 'shelf':
    case 'rack':
      return (
        <g>
          <rect width={w} height={h} {...s} />
          {Array.from({ length: Math.max(1, Math.floor(w / 0.8)) }, (_, i) => (
            <line key={i} x1={((i + 1) * w) / (Math.floor(w / 0.8) + 1)} y1={0} x2={((i + 1) * w) / (Math.floor(w / 0.8) + 1)} y2={h} {...t} />
          ))}
        </g>
      );
    case 'chest':
      return (
        <g>
          <rect width={w} height={h} {...s} />
          <line x1={0} y1={0} x2={w} y2={h} {...t} />
          <line x1={w} y1={0} x2={0} y2={h} {...t} />
        </g>
      );
    case 'console':
      return (
        <g>
          <rect width={w} height={h} {...s} />
          <line x1={0.15} y1={h * 0.35} x2={w - 0.15} y2={h * 0.35} {...t} />
        </g>
      );
    case 'bench':
      return (
        <g>
          <rect width={w} height={h} rx={0.1} {...s} />
          {[1, 2, 3].map((i) => (
            <line key={i} x1={0.1} y1={(i * h) / 4} x2={w - 0.1} y2={(i * h) / 4} {...t} />
          ))}
        </g>
      );
    case 'stool':
    case 'bin':
      return (
        <g>
          <circle cx={cx} cy={cy} r={r} {...s} />
          <circle cx={cx} cy={cy} r={r * 0.55} {...t} />
        </g>
      );
    case 'ottoman':
      return (
        <g>
          <rect width={w} height={h} rx={Math.min(w, h) * 0.3} {...s} />
          <rect x={w * 0.15} y={h * 0.15} width={w * 0.7} height={h * 0.7} rx={Math.min(w, h) * 0.2} {...t} />
        </g>
      );
    case 'beanbag':
      return <path d={`M${cx} ${h * 0.05} C${w * 1.05} ${h * 0.05} ${w} ${h} ${cx} ${h * 0.95} C0 ${h} ${-w * 0.05} ${h * 0.05} ${cx} ${h * 0.05}Z`} {...s} />;
    case 'basket':
      return (
        <g>
          <circle cx={cx} cy={cy} r={r} {...s} />
          {[-0.4, 0, 0.4].map((k) => (
            <line key={k} x1={cx + k * r - r * 0.5} y1={cy - r * 0.6} x2={cx + k * r + r * 0.5} y2={cy + r * 0.6} {...t} />
          ))}
        </g>
      );
    case 'screen':
      return <polyline points={Array.from({ length: 6 }, (_, i) => `${(i * w) / 5},${i % 2 ? h : 0}`).join(' ')} fill="none" stroke={INK} strokeWidth={L * 1.5} />;
    case 'aquarium':
      return (
        <g>
          <rect width={w} height={h} {...s} />
          <path d={`M0.2 ${cy} q${w / 8} -0.25 ${w / 4} 0 t${w / 4} 0 t${w / 4} 0`} {...t} />
        </g>
      );
    case 'piano':
      return (
        <g>
          <rect width={w} height={h} {...s} />
          <rect x={0.2} y={h * 0.6} width={w - 0.4} height={h * 0.3} fill="#fff" stroke={INK} strokeWidth={F} />
          {Array.from({ length: 12 }, (_, i) => (
            <line key={i} x1={0.2 + ((i + 1) * (w - 0.4)) / 13} y1={h * 0.6} x2={0.2 + ((i + 1) * (w - 0.4)) / 13} y2={h * 0.9} {...t} />
          ))}
        </g>
      );
    case 'mirror':
      return (
        <g>
          <rect width={w} height={h} fill="#eef4f7" stroke={INK} strokeWidth={L} />
          <line x1={w * 0.2} y1={h * 0.8} x2={w * 0.35} y2={h * 0.2} stroke="#9fb7c4" strokeWidth={F} />
        </g>
      );
    case 'crib':
      return (
        <g>
          <rect width={w} height={h} {...s} />
          {Array.from({ length: 9 }, (_, i) => (
            <line key={i} x1={((i + 1) * w) / 10} y1={0} x2={((i + 1) * w) / 10} y2={0.25} {...t} />
          ))}
          <rect x={0.3} y={0.35} width={w - 0.6} height={h - 0.7} rx={0.2} fill="#fff" stroke={INK} strokeWidth={F} />
        </g>
      );
    case 'swing':
      return (
        <g>
          <rect x={0} y={0} width={w} height={h} fill="none" stroke={INK} strokeWidth={F} strokeDasharray="0.3 0.2" />
          <rect x={w * 0.15} y={h * 0.3} width={w * 0.7} height={h * 0.4} {...s} />
        </g>
      );
    case 'birdbath':
      return (
        <g>
          <circle cx={cx} cy={cy} r={r} fill="#f1efe9" stroke={INK} strokeWidth={L} />
          <circle cx={cx} cy={cy} r={r * 0.7} fill={tint} stroke={INK} strokeWidth={F} />
        </g>
      );
    case 'umbrella':
      return (
        <g>
          <circle cx={cx} cy={cy} r={r} fill={tint} fillOpacity={0.7} stroke={INK} strokeWidth={L} />
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2;
            return <line key={i} x1={cx} y1={cy} x2={cx + Math.cos(a) * r} y2={cy + Math.sin(a) * r} {...t} />;
          })}
          <circle cx={cx} cy={cy} r={r * 0.4} fill="#fff" stroke={INK} strokeWidth={F} />
        </g>
      );
  }
}
