'use client';

import { useEffect, useMemo, useRef, useState, type ReactElement, type RefObject } from 'react';
import { Search, X } from 'lucide-react';
import type { Furniture, FurnitureKind, Layout } from '@/lib/schema';
import { CATALOG, CATALOG_BY_ID, CATEGORIES } from '@/lib/catalog/items';
import { buildSequence, CREWS, toolGroup, toolLabel, type Crew, type Placement, type Tool } from '@/lib/build/sequence';
import { FurnitureSymbol } from './symbols';

// ---------------------------------------------------------------- toolbar icons

const STRUCT_ICON: Record<string, ReactElement> = {
  room: <rect x={2} y={2} width={20} height={20} fill="#fff" stroke="#2a2e37" strokeWidth={2.5} />,
  door: (
    <g fill="none" stroke="#2a2e37" strokeWidth={1.6}>
      <line x1={3} y1={21} x2={21} y2={21} strokeWidth={2.5} />
      <line x1={5} y1={21} x2={5} y2={5} />
      <path d="M5 5 A16 16 0 0 1 21 21" strokeDasharray="2 1.5" />
    </g>
  ),
  window: (
    <g fill="none" stroke="#2a2e37" strokeWidth={1.4}>
      <rect x={2} y={9} width={20} height={6} fill="#fff" />
      <line x1={2} y1={12} x2={22} y2={12} />
    </g>
  ),
  ventilator: (
    <g fill="none" stroke="#2a2e37" strokeWidth={1.4}>
      <rect x={6} y={9} width={12} height={6} fill="#fff" />
      <line x1={6} y1={12} x2={18} y2={12} />
    </g>
  ),
  lawn: <rect x={2} y={4} width={20} height={16} rx={2} fill="#dcebd2" stroke="#8d927f" strokeWidth={1.2} />,
  parking: (
    <g>
      <rect x={2} y={4} width={20} height={16} rx={2} fill="#ecebe6" stroke="#8d927f" strokeWidth={1.2} />
      <text x={12} y={16.5} textAnchor="middle" fontSize={10} fontWeight={700} fill="#4a5160" fontFamily="sans-serif">
        P
      </text>
    </g>
  ),
};

/** A piece drawn at rot 0 for the toolbar, using the size it has in this plan when it is in one. */
function sampleOf(tool: Tool, layout?: Layout): Furniture | null {
  if (tool.startsWith('item:')) {
    const c = CATALOG_BY_ID.get(tool.slice(5));
    return c ? { kind: 'decor', item: c.id, x: 0, y: 0, w: c.w || 4, h: c.h || 3, rot: 0 } : null;
  }
  if (tool in STRUCT_ICON) return null;
  const all = layout ? [...layout.floors.flatMap((f) => f.furniture), ...layout.site] : [];
  const it = all.find((f) => f.kind === tool);
  const DEFAULT: Partial<Record<FurnitureKind, [number, number]>> = {
    bed_king: [6, 6.5],
    bed_queen: [5, 6.5],
    bed_single: [3, 6.5],
    nightstand: [1.5, 1.5],
    wardrobe: [6, 2],
    sofa3: [7, 3],
    sofa2: [5, 3],
    armchair: [2.8, 2.8],
    coffee_table: [3.5, 2],
    tv_unit: [5, 1.5],
    dining_table: [6, 6.4],
    counter: [6, 2],
    sink_kitchen: [2.5, 1.8],
    hob: [2, 1.8],
    fridge: [2.5, 2.3],
    wc: [1.5, 2.3],
    basin: [1.8, 1.4],
    shower: [3, 3],
    desk: [4, 2],
    chair: [1.6, 1.6],
    bookshelf: [3, 1.2],
    pooja_unit: [2.5, 1.5],
    shelves: [3, 1.5],
    washing_machine: [2, 2],
    utility_sink: [1.8, 1.5],
    car: [5.8, 13.5],
    tree: [4, 4],
    shrub: [1.6, 1.6],
    planter: [1.5, 1.5],
  };
  if (!it) {
    const [w, h] = DEFAULT[tool as FurnitureKind] ?? [3, 2];
    return { kind: tool as FurnitureKind, x: 0, y: 0, w, h, rot: 0 };
  }
  const swap = it.rot === 90 || it.rot === 270;
  return { ...it, x: 0, y: 0, w: swap ? it.h : it.w, h: swap ? it.w : it.h, rot: 0 };
}

export function ToolIcon({ tool, layout, size = 30 }: { tool: Tool; layout?: Layout; size?: number }) {
  const icon = STRUCT_ICON[tool];
  if (icon)
    return (
      <svg viewBox="0 0 24 24" width={size} height={size}>
        {icon}
      </svg>
    );
  const f = sampleOf(tool, layout);
  if (!f) return null;
  const p = Math.max(f.w, f.h) * 0.08;
  return (
    <svg viewBox={`${-p} ${-p} ${f.w + 2 * p} ${f.h + 2 * p}`} width={size} height={size}>
      <FurnitureSymbol f={f} />
    </svg>
  );
}

// ---------------------------------------------------------------- catalog panel

function Tile({ tool, layout, slotRef, glow }: { tool: Tool; layout?: Layout; slotRef?: (el: HTMLDivElement | null) => void; glow?: string }) {
  return (
    <div
      ref={slotRef}
      title={toolLabel(tool)}
      className="grid h-12 place-items-center rounded-md border bg-card transition-[box-shadow,border-color] duration-150"
      style={glow ? { borderColor: glow, boxShadow: `0 0 0 2px ${glow}55` } : { borderColor: 'var(--color-line)' }}
    >
      <ToolIcon tool={tool} layout={layout} size={28} />
    </div>
  );
}

const ALL_TOOLS: Tool[] = [
  'room',
  'door',
  'window',
  'ventilator',
  'lawn',
  'parking',
  ...(['bed_king', 'bed_queen', 'bed_single', 'nightstand', 'wardrobe', 'sofa3', 'sofa2', 'armchair', 'coffee_table', 'tv_unit', 'dining_table', 'counter', 'sink_kitchen', 'hob', 'fridge', 'wc', 'basin', 'shower', 'desk', 'chair', 'bookshelf', 'pooja_unit', 'shelves', 'washing_machine', 'utility_sink', 'car', 'tree', 'shrub', 'planter'] as Tool[]),
  ...CATALOG.map((c) => `item:${c.id}` as Tool),
];

/** Browse everything the agents can place, by group, with search. */
export function CatalogPanel({ layout, onClose }: { layout?: Layout; onClose: () => void }) {
  const [q, setQ] = useState('');
  const groups = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = ALL_TOOLS.filter((t) => words.every((w) => `${toolLabel(t)} ${toolGroup(t)}`.toLowerCase().includes(w)));
    const order = ['Structure', 'Furniture', ...CATEGORIES];
    const map = new Map<string, Tool[]>();
    for (const t of hits) map.set(toolGroup(t), [...(map.get(toolGroup(t)) ?? []), t]);
    return order.filter((g) => map.has(g)).map((g) => [g, map.get(g)!] as const);
  }, [q]);
  return (
    <div className="absolute bottom-10 left-3 top-3 z-10 flex w-60 flex-col overflow-hidden rounded-xl border border-line bg-card/95 shadow-lg backdrop-blur">
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <span className="text-xs font-semibold">Catalog · {ALL_TOOLS.length} items</span>
        <button onClick={onClose} className="text-ink-3 hover:text-ink" aria-label="Close catalog">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <label className="mx-2 mt-2 flex items-center gap-1.5 rounded-md border border-line bg-paper px-2 py-1">
        <Search className="h-3.5 w-3.5 text-ink-3" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search: vase, rug, lamp…" className="w-full bg-transparent text-xs outline-none" />
      </label>
      <div className="scrollbar-thin flex-1 space-y-3 overflow-y-auto p-2">
        {groups.map(([g, tools]) => (
          <section key={g}>
            <h3 className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-3">
              {g} <span className="font-normal">· {tools.length}</span>
            </h3>
            <div className="grid grid-cols-4 gap-1">
              {tools.map((t) => (
                <Tile key={t} tool={t} layout={layout} />
              ))}
            </div>
          </section>
        ))}
        {!groups.length && <p className="px-1 text-xs text-ink-3">Nothing matches “{q}”.</p>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- build playback

type Anchor = { slot: Tool } | { plan: [number, number] } | { px: [number, number] };
type Phase = 'enter' | 'toTool' | 'grab' | 'toStart' | 'draw' | 'toTarget' | 'drop' | 'leave' | 'done';

interface Agent {
  crew: Crew;
  queue: Placement[];
  i: number;
  phase: Phase;
  t0: number;
  dur: number;
  from: Anchor;
  to: Anchor;
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/**
 * Agent cursors build the finished plan on the canvas: each takes a room, door, window or piece from the toolbar
 * and drags it to the spot the solver chose. Purely a replay of the result; nothing here changes the plan.
 */
export default function AgentBuild({
  svg,
  layout,
  floor,
  onPlaced,
  onDone,
  onSkip,
  title = 'Agents are building',
}: {
  svg: RefObject<SVGSVGElement | null>;
  layout: Layout;
  floor: number;
  onPlaced: (key: string) => void;
  onDone: () => void;
  /** Skip the rest of the build (every floor). */
  onSkip?: () => void;
  title?: string;
}) {
  const seq = useMemo(() => buildSequence(layout, floor), [layout, floor]);
  const crews = useMemo(() => (Object.keys(seq.queues) as Crew[]).filter((c) => seq.queues[c]!.length), [seq]);
  const root = useRef<HTMLDivElement>(null);
  const slots = useRef(new Map<Tool, HTMLDivElement>());
  const cursorEls = useRef(new Map<Crew, HTMLDivElement>());
  const ghostEls = useRef(new Map<Crew, HTMLDivElement>());
  const boxEls = useRef(new Map<Crew, HTMLDivElement>());
  const [carrying, setCarrying] = useState<Partial<Record<Crew, Placement | null>>>({});
  const [placedCount, setPlacedCount] = useState(0);
  const cb = useRef({ onPlaced, onDone });
  cb.current = { onPlaced, onDone };

  useEffect(() => {
    const longest = Math.max(...crews.map((c) => seq.queues[c]!.length), 1);
    // Aim for ~18 s per plan (~12 s a floor when there are several), but never so fast it becomes a blur.
    const budget = layout.floors.length > 1 ? 12000 : 18000;
    const move = Math.min(520, Math.max(150, (budget / longest - 260) / 2));
    const now = performance.now();
    const agents: Agent[] = crews.map((crew, k) => ({ crew, queue: seq.queues[crew]!, i: 0, phase: 'enter', t0: now + k * 220, dur: 400, from: { slot: seq.queues[crew]![0].tool }, to: { slot: seq.queues[crew]![0].tool } }));
    let raf = 0;
    let finished = false;

    const local = (cx: number, cy: number): [number, number] => {
      const r = root.current!.getBoundingClientRect();
      return [cx - r.left, cy - r.top];
    };
    const resolve = (a: Anchor): [number, number] | null => {
      if ('px' in a) return a.px;
      if ('slot' in a) {
        const el = slots.current.get(a.slot);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return local(r.left + r.width / 2, r.top + r.height / 2);
      }
      const m = svg.current?.getScreenCTM();
      if (!m) return null;
      const p = new DOMPoint(a.plan[0], a.plan[1]).matrixTransform(m);
      return local(p.x, p.y);
    };
    const scale = () => svg.current?.getScreenCTM()?.a ?? 1;
    const go = (a: Agent, phase: Phase, to: Anchor, dur: number, t: number) => {
      a.from = a.to;
      a.to = to;
      a.phase = phase;
      a.t0 = t;
      a.dur = dur;
    };

    const frame = (t: number) => {
      if (!root.current) return;
      let active = 0;
      for (const a of agents) {
        const el = cursorEls.current.get(a.crew);
        const ghost = ghostEls.current.get(a.crew);
        const box = boxEls.current.get(a.crew);
        if (t < a.t0 && a.phase === 'enter') {
          active++;
          continue;
        }
        const k = Math.min(1, Math.max(0, (t - a.t0) / a.dur));
        const p0 = resolve(a.from);
        const p1 = resolve(a.to);
        const e = ease(k);
        const pos: [number, number] | null = p0 && p1 ? [p0[0] + (p1[0] - p0[0]) * e, p0[1] + (p1[1] - p0[1]) * e] : (p1 ?? p0);
        if (el && pos) {
          el.style.transform = `translate(${pos[0]}px, ${pos[1]}px)`;
          el.style.opacity = a.phase === 'done' ? '0' : '1';
        }
        const item = a.queue[a.i];
        // The carried piece follows the cursor at true plan scale.
        if (ghost && pos && item && (a.phase === 'toTarget' || a.phase === 'grab') && item.action === 'drop') {
          const s = scale();
          const w = item.item ? item.rect.w * s : 26;
          const h = item.item ? item.rect.h * s : 26;
          ghost.style.width = `${w}px`;
          ghost.style.height = `${h}px`;
          ghost.style.transform = `translate(${pos[0] - w / 2}px, ${pos[1] - h / 2}px)`;
          ghost.style.opacity = '0.9';
        } else if (ghost) ghost.style.opacity = '0';
        // Rooms and open spaces are dragged out as a rectangle from one corner to the other.
        if (box && item && a.phase === 'draw' && pos) {
          const c0 = resolve({ plan: [item.rect.x, item.rect.y] });
          if (c0) {
            box.style.transform = `translate(${Math.min(c0[0], pos[0])}px, ${Math.min(c0[1], pos[1])}px)`;
            box.style.width = `${Math.abs(pos[0] - c0[0])}px`;
            box.style.height = `${Math.abs(pos[1] - c0[1])}px`;
            box.style.opacity = '1';
          }
        } else if (box) box.style.opacity = '0';

        if (a.phase === 'done') continue;
        active++;
        // Advance the agent's little state machine, several steps at once if frames were skipped (e.g. a background tab),
        // each step starting when the previous one ended so the schedule never drifts.
        let guard = 0;
        while ((a.phase as Phase) !== 'done' && t >= a.t0 + a.dur && guard++ < 40) {
          const te = a.t0 + a.dur;
          const it = a.queue[a.i];
          if (a.phase === 'enter' || a.phase === 'toTool') {
            slots.current.get(it.tool)?.scrollIntoView({ block: 'nearest' });
            go(a, 'grab', { slot: it.tool }, 140, te);
            setCarrying((c) => ({ ...c, [a.crew]: it }));
          } else if (a.phase === 'grab') {
            if (it.action === 'draw') go(a, 'toStart', { plan: [it.rect.x, it.rect.y] }, move, te);
            else go(a, 'toTarget', { plan: [it.at.x, it.at.y] }, move, te);
          } else if (a.phase === 'toStart') {
            go(a, 'draw', { plan: [it.rect.x + it.rect.w, it.rect.y + it.rect.h] }, move * 1.3, te);
          } else if (a.phase === 'draw' || a.phase === 'toTarget') {
            cb.current.onPlaced(it.key);
            setPlacedCount((n) => n + 1);
            setCarrying((c) => ({ ...c, [a.crew]: null }));
            go(a, 'drop', a.to, 110, te);
          } else if (a.phase === 'drop') {
            a.i++;
            const next = a.queue[a.i];
            if (next) go(a, 'toTool', { slot: next.tool }, move, te);
            else go(a, 'done', a.to, 400, te);
          }
        }
      }
      if (!active && !finished) {
        finished = true;
        setTimeout(() => cb.current.onDone(), 500);
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [seq, crews, svg]);

  const skip = () => {
    if (onSkip) return onSkip();
    for (const p of Object.values(seq.queues).flat()) cb.current.onPlaced(p.key);
    cb.current.onDone();
  };

  const glow = new Map<Tool, string>();
  for (const c of crews) {
    const p = carrying[c];
    if (p) glow.set(p.tool, CREWS[c].color);
  }
  const groups = useMemo(() => {
    const map = new Map<string, Tool[]>();
    for (const t of seq.palette) map.set(toolGroup(t), [...(map.get(toolGroup(t)) ?? []), t]);
    return [...map.entries()];
  }, [seq]);

  return (
    <div ref={root} className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {/* toolbar the agents pick from */}
      <div className="pointer-events-auto absolute bottom-10 left-3 top-3 flex w-52 flex-col overflow-hidden rounded-xl border border-line bg-card/95 shadow-lg backdrop-blur">
        <div className="border-b border-line px-3 py-2">
          <p className="text-xs font-semibold">{title}</p>
          <p className="font-mono text-[10px] text-ink-3">
            {placedCount} of {seq.total} placed · from {ALL_TOOLS.length} catalog items
          </p>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-paper-2">
            <div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${(placedCount / Math.max(seq.total, 1)) * 100}%` }} />
          </div>
        </div>
        <div className="scrollbar-thin flex-1 space-y-2.5 overflow-y-auto p-2">
          {groups.map(([g, tools]) => (
            <section key={g}>
              <h3 className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-3">{g}</h3>
              <div className="grid grid-cols-4 gap-1">
                {tools.map((t) => (
                  <Tile
                    key={t}
                    tool={t}
                    layout={layout}
                    glow={glow.get(t)}
                    slotRef={(el) => {
                      if (el) slots.current.set(t, el);
                      else slots.current.delete(t);
                    }}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
        <div className="flex flex-wrap gap-x-2 gap-y-1 border-t border-line px-3 py-2">
          {crews.map((c) => (
            <span key={c} className="inline-flex items-center gap-1 text-[10px] text-ink-2">
              <span className="h-2 w-2 rounded-full" style={{ background: CREWS[c].color }} />
              {CREWS[c].name}
            </span>
          ))}
        </div>
      </div>

      <button onClick={skip} className="pointer-events-auto absolute bottom-10 right-3 rounded-full border border-line bg-card px-3 py-1 text-xs text-ink-2 shadow-sm hover:border-ink/30">
        Skip to finished plan
      </button>

      {crews.map((c) => {
        const color = CREWS[c].color;
        const p = carrying[c];
        return (
          <div key={c}>
            {/* rectangle being dragged out */}
            <div
              ref={(el) => {
                if (el) boxEls.current.set(c, el);
              }}
              className="absolute left-0 top-0 rounded-[2px] opacity-0"
              style={{ border: `2px dashed ${color}`, background: `${color}14` }}
            />
            {/* carried piece */}
            <div
              ref={(el) => {
                if (el) ghostEls.current.set(c, el);
              }}
              className="absolute left-0 top-0 opacity-0"
              style={{ filter: `drop-shadow(0 3px 4px rgba(0,0,0,.25))` }}
            >
              {p?.item ? (
                <svg viewBox={`${p.item.x} ${p.item.y} ${p.item.w} ${p.item.h}`} width="100%" height="100%" overflow="visible">
                  <FurnitureSymbol f={p.item} />
                </svg>
              ) : p ? (
                <ToolIcon tool={p.tool} size={26} />
              ) : null}
            </div>
            {/* cursor */}
            <div
              ref={(el) => {
                if (el) cursorEls.current.set(c, el);
              }}
              className="absolute left-0 top-0 opacity-0 transition-opacity duration-300"
            >
              <svg width="20" height="22" viewBox="0 0 20 22" className="-translate-x-[3px] -translate-y-[2px] drop-shadow">
                <path d="M3 2 L3 18 L7.5 14 L10.5 20.5 L13 19.4 L10.2 13 L16.5 13 Z" fill={color} stroke="#fff" strokeWidth={1.5} strokeLinejoin="round" />
              </svg>
              <div className="ml-4 -mt-1 w-max max-w-56 rounded-md px-1.5 py-0.5 text-[10px] leading-tight text-white shadow" style={{ background: color }}>
                <span className="font-semibold">{CREWS[c].name}</span>
                {p && <span className="block opacity-90">{p.action === 'draw' ? `Drawing ${p.label}` : p.label}</span>}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

