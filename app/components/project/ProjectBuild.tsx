'use client';

import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Building2, Car, DoorOpen, House, Layers, Puzzle, Route, TreePine, Trees, Waves, type LucideIcon } from 'lucide-react';
import { floorsLabel } from '@/lib/project/massing';
import type { Box, ProjectLayout } from '@/lib/project/types';

type Tool = 'fire' | 'entry' | 'tower' | 'parking' | 'basement' | 'club' | 'park' | 'pool' | 'play' | 'trees';
type Crew = 'site' | 'tower' | 'parking' | 'landscape';

const TOOLS: Record<Tool, { label: string; icon: LucideIcon; group: string }> = {
  fire: { label: 'Fire road', icon: Route, group: 'Site' },
  entry: { label: 'Entry & gate', icon: DoorOpen, group: 'Site' },
  tower: { label: 'Tower', icon: Building2, group: 'Buildings' },
  club: { label: 'Clubhouse', icon: House, group: 'Buildings' },
  parking: { label: 'Car parking', icon: Car, group: 'Parking' },
  basement: { label: 'Basement', icon: Layers, group: 'Parking' },
  park: { label: 'Park', icon: Trees, group: 'Landscape' },
  pool: { label: 'Pool', icon: Waves, group: 'Landscape' },
  play: { label: 'Play area', icon: Puzzle, group: 'Landscape' },
  trees: { label: 'Trees', icon: TreePine, group: 'Landscape' },
};

const CREWS: Record<Crew, { name: string; color: string }> = {
  site: { name: 'Site agent', color: '#2f5d8a' },
  tower: { name: 'Tower agent', color: '#b4532a' },
  parking: { name: 'Parking agent', color: '#7c4dbd' },
  landscape: { name: 'Landscape agent', color: '#3f7d4e' },
};

interface Item {
  key: string;
  tool: Tool;
  label: string;
  rect: Box;
  drop?: boolean; // dropped at the centre instead of dragged out
}

function sequence(l: ProjectLayout): Record<Crew, Item[]> {
  const f = l.fireRoad;
  const xs = f.flatMap((b) => [b.x, b.x + b.w]);
  const ys = f.flatMap((b) => [b.y, b.y + b.h]);
  const ring: Box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  const q: Record<Crew, Item[]> = { site: [], tower: [], parking: [], landscape: [] };
  q.site.push({ key: 'fire', tool: 'fire', label: 'Fire tender road loop', rect: ring });
  if (l.dropOff) q.site.push({ key: 'drop', tool: 'entry', label: 'Entry, gate and drop-off', rect: l.dropOff });
  for (const t of l.towers) q.tower.push({ key: `t:${t.id}`, tool: 'tower', label: `${t.label} · ${floorsLabel(t.floors, l.stilt)}`, rect: t.box });
  if (l.clubhouse) q.site.push({ key: 'club', tool: 'club', label: 'Clubhouse', rect: l.clubhouse });
  for (const p of l.surfaceParking) q.parking.push({ key: 'parking', tool: 'parking', label: `${p.spaces} open car spaces`, rect: p.box });
  if (l.basement) q.parking.push({ key: 'basement', tool: 'basement', label: `Basement · ${l.basement.levels} level${l.basement.levels > 1 ? 's' : ''}`, rect: l.basement.box });
  for (const p of l.park) q.landscape.push({ key: 'park', tool: 'park', label: 'Central park', rect: p });
  if (l.pool) q.landscape.push({ key: 'pool', tool: 'pool', label: 'Swimming pool', rect: l.pool });
  if (l.play) q.landscape.push({ key: 'play', tool: 'play', label: "Kids' play area", rect: l.play });
  q.landscape.push({ key: 'trees', tool: 'trees', label: 'Trees around the park', rect: l.park[0], drop: true });
  return q;
}

type Phase = 'wait' | 'toTool' | 'grab' | 'toStart' | 'draw' | 'drop' | 'done';
type Anchor = { slot: Tool } | { plan: [number, number] };
interface Agent {
  crew: Crew;
  queue: Item[];
  i: number;
  phase: Phase;
  t0: number;
  dur: number;
  from: Anchor;
  to: Anchor;
}
const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);

/**
 * Agent cursors lay out the finished project on the site plan: roads, towers, parking and landscape, each
 * taken from the toolbar and dragged out to the size the solver chose.
 */
export default function ProjectBuild({ svg, layout, onPlaced, onDone }: { svg: RefObject<SVGSVGElement | null>; layout: ProjectLayout; onPlaced: (key: string) => void; onDone: () => void }) {
  const queues = useMemo(() => sequence(layout), [layout]);
  const crews = useMemo(() => (Object.keys(queues) as Crew[]).filter((c) => queues[c].length), [queues]);
  const total = crews.reduce((n, c) => n + queues[c].length, 0);
  const root = useRef<HTMLDivElement>(null);
  const slots = useRef(new Map<Tool, HTMLDivElement>());
  const cursorEls = useRef(new Map<Crew, HTMLDivElement>());
  const boxEls = useRef(new Map<Crew, HTMLDivElement>());
  const [carrying, setCarrying] = useState<Partial<Record<Crew, Item | null>>>({});
  const [placed, setPlaced] = useState(0);
  const cb = useRef({ onPlaced, onDone });
  cb.current = { onPlaced, onDone };

  useEffect(() => {
    const longest = Math.max(...crews.map((c) => queues[c].length), 1);
    const move = Math.min(650, Math.max(220, (14000 / longest - 400) / 2.3));
    const now = performance.now();
    const agents: Agent[] = crews.map((crew, k) => ({ crew, queue: queues[crew], i: 0, phase: 'wait', t0: now, dur: 300 + k * 350, from: { slot: queues[crew][0].tool }, to: { slot: queues[crew][0].tool } }));
    let raf = 0;
    let finished = false;
    const local = (cx: number, cy: number): [number, number] => {
      const r = root.current!.getBoundingClientRect();
      return [cx - r.left, cy - r.top];
    };
    const resolve = (a: Anchor): [number, number] | null => {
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
        const box = boxEls.current.get(a.crew);
        const k = Math.min(1, Math.max(0, (t - a.t0) / a.dur));
        const p0 = resolve(a.from);
        const p1 = resolve(a.to);
        const e = ease(k);
        const pos: [number, number] | null = p0 && p1 ? [p0[0] + (p1[0] - p0[0]) * e, p0[1] + (p1[1] - p0[1]) * e] : (p1 ?? p0);
        if (el && pos) {
          el.style.transform = `translate(${pos[0]}px, ${pos[1]}px)`;
          el.style.opacity = a.phase === 'done' || a.phase === 'wait' ? '0' : '1';
        }
        const it = a.queue[a.i];
        if (box && it && a.phase === 'draw' && pos) {
          const c0 = resolve({ plan: [it.rect.x, it.rect.y] });
          if (c0) {
            box.style.transform = `translate(${Math.min(c0[0], pos[0])}px, ${Math.min(c0[1], pos[1])}px)`;
            box.style.width = `${Math.abs(pos[0] - c0[0])}px`;
            box.style.height = `${Math.abs(pos[1] - c0[1])}px`;
            box.style.opacity = '1';
          }
        } else if (box) box.style.opacity = '0';
        if (a.phase === 'done') continue;
        active++;
        let guard = 0;
        while ((a.phase as Phase) !== 'done' && t >= a.t0 + a.dur && guard++ < 40) {
          const te = a.t0 + a.dur;
          const cur = a.queue[a.i];
          if (a.phase === 'wait' || a.phase === 'toTool') {
            go(a, 'grab', { slot: cur.tool }, 160, te);
            setCarrying((c) => ({ ...c, [a.crew]: cur }));
          } else if (a.phase === 'grab') {
            if (cur.drop) go(a, 'toStart', { plan: [cur.rect.x + cur.rect.w / 2, cur.rect.y + cur.rect.h / 2] }, move, te);
            else go(a, 'toStart', { plan: [cur.rect.x, cur.rect.y] }, move, te);
          } else if (a.phase === 'toStart') {
            if (cur.drop) go(a, 'drop', a.to, 1, te);
            else go(a, 'draw', { plan: [cur.rect.x + cur.rect.w, cur.rect.y + cur.rect.h] }, move * 1.3, te);
          } else if (a.phase === 'draw' || (a.phase === 'drop' && a.dur === 1)) {
            cb.current.onPlaced(cur.key);
            setPlaced((n) => n + 1);
            setCarrying((c) => ({ ...c, [a.crew]: null }));
            go(a, 'drop', a.to, 140, te);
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
        setTimeout(() => cb.current.onDone(), 700);
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [queues, crews, svg]);

  const glow = new Map<Tool, string>();
  for (const c of crews) {
    const p = carrying[c];
    if (p) glow.set(p.tool, CREWS[c].color);
  }
  const used = new Set(crews.flatMap((c) => queues[c].map((i) => i.tool)));
  const groups = [...new Set(Object.values(TOOLS).map((t) => t.group))];

  return (
    <div ref={root} className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      <div className="pointer-events-auto absolute bottom-10 left-3 top-3 flex w-56 flex-col overflow-hidden rounded-lg border border-line bg-card/95 shadow-lg backdrop-blur">
        <div className="border-b border-line px-3 py-2">
          <p className="text-xs font-semibold">Agents are laying out the project</p>
          <p className="font-mono text-[10px] text-ink-3">
            {placed} of {total} placed
          </p>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-paper-2">
            <div className="h-full bg-accent transition-[width] duration-200" style={{ width: `${(placed / Math.max(total, 1)) * 100}%` }} />
          </div>
        </div>
        <div className="scrollbar-thin flex-1 space-y-2.5 overflow-y-auto p-2">
          {groups.map((g) => (
            <section key={g}>
              <h3 className="kicker mb-1">{g}</h3>
              <div className="grid grid-cols-3 gap-1">
                {(Object.keys(TOOLS) as Tool[])
                  .filter((t) => TOOLS[t].group === g)
                  .map((t) => {
                    const Icon = TOOLS[t].icon;
                    const c = glow.get(t);
                    return (
                      <div
                        key={t}
                        ref={(el) => {
                          if (el) slots.current.set(t, el);
                          else slots.current.delete(t);
                        }}
                        className={`flex flex-col items-center gap-0.5 rounded-md border px-1 py-1.5 text-[10px] transition ${used.has(t) ? 'text-ink-2' : 'text-ink-3 opacity-50'}`}
                        style={c ? { borderColor: c, boxShadow: `0 0 0 2px ${c}33`, background: '#fff' } : { borderColor: 'var(--color-line)' }}
                      >
                        <Icon className="h-4 w-4" />
                        {TOOLS[t].label}
                      </div>
                    );
                  })}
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

      {crews.map((c) => {
        const color = CREWS[c].color;
        const p = carrying[c];
        return (
          <div key={c}>
            <div
              ref={(el) => {
                if (el) boxEls.current.set(c, el);
              }}
              className="absolute left-0 top-0 rounded-[2px] opacity-0"
              style={{ border: `2px dashed ${color}`, background: `${color}14` }}
            />
            <div
              ref={(el) => {
                if (el) cursorEls.current.set(c, el);
              }}
              className="absolute left-0 top-0 opacity-0 transition-opacity duration-300"
            >
              <svg width="20" height="22" viewBox="0 0 20 22" className="-translate-x-[3px] -translate-y-[2px] drop-shadow">
                <path d="M3 2 L3 18 L7.5 14 L10.5 20.5 L13 19.4 L10.2 13 L16.5 13 Z" fill={color} stroke="#fff" strokeWidth={1.5} strokeLinejoin="round" />
              </svg>
              <div className="-mt-1 ml-4 w-max max-w-56 rounded-md px-1.5 py-0.5 text-[10px] leading-tight text-white shadow" style={{ background: color }}>
                <span className="font-semibold">{CREWS[c].name}</span>
                {p && <span className="block opacity-90">{p.label}</span>}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
