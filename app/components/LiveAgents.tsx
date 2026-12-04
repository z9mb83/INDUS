'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { plotSize } from '@/lib/solver/geometry';
import type { TraceStep } from './AgentTrace';

/** One cursor per pipeline agent; it works on the canvas while its step runs and shows what it is doing. */
const AGENTS: Record<string, { name: string; color: string; zone: 'edge' | 'setback' | 'inside' | 'rooms' }> = {
  parse: { name: 'Requirements agent', color: '#2f5d8a', zone: 'edge' },
  retrieve: { name: 'Rules agent (RAG)', color: '#7c4dbd', zone: 'setback' },
  plan: { name: 'Planning agent', color: '#0e7c86', zone: 'inside' },
  solve: { name: 'Layout solver', color: '#c2552d', zone: 'rooms' },
  review: { name: 'Rule checker', color: '#3f7d4e', zone: 'rooms' },
  critic: { name: 'Review agent', color: '#b4407a', zone: 'inside' },
  explain: { name: 'Explainer', color: '#b7791f', zone: 'inside' },
};

const LINGER = 2200; // ms a finished agent stays on screen with its result

interface Plot {
  width: number;
  depth: number;
  roadSide: 'N' | 'E' | 'S' | 'W';
}

function pick(zone: string, W: number, D: number, i: number): [number, number] {
  const r = (n: number) => {
    const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  if (zone === 'edge') {
    const corners: [number, number][] = [
      [0, 0],
      [W, 0],
      [W, D],
      [0, D],
    ];
    return corners[i % 4];
  }
  if (zone === 'setback') {
    const side = Math.floor(r(1) * 4);
    const t = r(2);
    const m = 2;
    return side === 0 ? [t * W, m] : side === 1 ? [W - m, t * D] : side === 2 ? [t * W, D - m] : [m, t * D];
  }
  const m = zone === 'rooms' ? 0.25 : 0.15;
  return [W * (m + r(3) * (1 - 2 * m)), D * (m + r(4) * (1 - 2 * m))];
}

/** Cursors over any SVG drawn in plan feet (the draft board or the current plan while it is being refined). */
export function LiveCursors({ svg, plot, steps }: { svg: RefObject<SVGSVGElement | null>; plot: Plot; steps: TraceStep[] }) {
  const root = useRef<HTMLDivElement>(null);
  const els = useRef(new Map<string, HTMLDivElement>());
  const doneAt = useRef(new Map<string, number>());
  const [, tick] = useState(0);
  const { W, D } = plotSize(plot);

  // Latest status per node.
  const latest = new Map<string, TraceStep>();
  for (const s of steps) latest.set(s.node, s);
  for (const [node, s] of latest) if (s.status !== 'running' && !doneAt.current.has(node)) doneAt.current.set(node, Date.now());
  for (const [node, s] of latest) if (s.status === 'running') doneAt.current.delete(node);
  const now = Date.now();
  const visible = [...latest.values()].filter((s) => AGENTS[s.node] && (s.status === 'running' || now - (doneAt.current.get(s.node) ?? now) < LINGER));

  // Re-render once lingering cursors should disappear.
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const state = new Map<string, { p: [number, number]; target: [number, number]; next: number; i: number }>();
    let raf = 0;
    let last = performance.now();
    const frame = (t: number) => {
      const dt = t - last;
      last = t;
      const m = svg.current?.getScreenCTM();
      const r = root.current?.getBoundingClientRect();
      if (m && r)
        for (const [node, el] of els.current) {
          const a = AGENTS[node];
          if (!a) continue;
          let s = state.get(node);
          if (!s) {
            const start = pick(a.zone, W, D, node.length);
            s = { p: [W / 2, D + 4], target: start, next: t + 900, i: node.length };
            state.set(node, s);
          }
          if (t > s.next) {
            s.i++;
            s.target = pick(a.zone, W, D, s.i);
            s.next = t + 700 + ((s.i * 397) % 700);
          }
          const k = 1 - Math.exp(-dt / 160);
          s.p = [s.p[0] + (s.target[0] - s.p[0]) * k, s.p[1] + (s.target[1] - s.p[1]) * k];
          const q = new DOMPoint(s.p[0], s.p[1]).matrixTransform(m);
          el.style.transform = `translate(${q.x - r.left}px, ${q.y - r.top}px)`;
        }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [svg, W, D]);

  return (
    <div ref={root} className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {visible.map((s) => {
        const a = AGENTS[s.node];
        return (
          <div
            key={s.node}
            ref={(el) => {
              if (el) els.current.set(s.node, el);
              else els.current.delete(s.node);
            }}
            className="absolute left-0 top-0"
          >
            <svg width="20" height="22" viewBox="0 0 20 22" className="-translate-x-[3px] -translate-y-[2px] drop-shadow">
              <path d="M3 2 L3 18 L7.5 14 L10.5 20.5 L13 19.4 L10.2 13 L16.5 13 Z" fill={a.color} stroke="#fff" strokeWidth={1.5} strokeLinejoin="round" />
            </svg>
            <div className="-mt-1 ml-4 w-max max-w-60 rounded-md px-1.5 py-0.5 text-[10px] leading-tight text-white shadow" style={{ background: a.color }}>
              <span className="font-semibold">
                {s.status === 'running' ? '' : s.status === 'error' ? '✕ ' : '✓ '}
                {a.name}
              </span>
              {s.detail && <span className="block opacity-90">{s.detail.length > 90 ? `${s.detail.slice(0, 88)}…` : s.detail}</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Empty plot drawn to scale while the first plan is worked out, so the agents have a canvas to work on. */
export function DraftBoard({ plot, steps, svgRef }: { plot: Plot; steps: TraceStep[]; svgRef: RefObject<SVGSVGElement | null> }) {
  const { W, D } = plotSize(plot);
  const pad = 8;
  const vertical = plot.roadSide === 'E' || plot.roadSide === 'W';
  const road =
    plot.roadSide === 'N'
      ? { x: -pad, y: -pad + 0.5, w: W + pad * 2, h: pad - 3 }
      : plot.roadSide === 'S'
        ? { x: -pad, y: D + 2.5, w: W + pad * 2, h: pad - 3 }
        : plot.roadSide === 'W'
          ? { x: -pad + 0.5, y: -pad, w: pad - 3, h: D + pad * 2 }
          : { x: W + 2.5, y: -pad, w: pad - 3, h: D + pad * 2 };
  const planning = steps.some((s) => s.node === 'plan' || s.node === 'solve');
  return (
    <div className="relative h-full w-full">
      <svg ref={svgRef} viewBox={`${-pad} ${-pad} ${W + pad * 2} ${D + pad * 2}`} className="h-full w-full p-3">
        <rect {...road} fill="#dedbd4" />
        <text x={road.x + road.w / 2} y={road.y + road.h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={0.9} letterSpacing={0.4} fill="#8a8578" transform={vertical ? `rotate(-90 ${road.x + road.w / 2} ${road.y + road.h / 2})` : undefined} style={{ fontFamily: 'var(--font-sans)', fontWeight: 600 }}>
          ROAD
        </text>
        <rect x={0} y={0} width={W} height={D} fill="#fffdf8" stroke="#1f2430" strokeWidth={0.12} strokeDasharray="1.2 0.4 0.2 0.4" />
        {planning && <rect x={W * 0.12} y={D * 0.12} width={W * 0.76} height={D * 0.76} fill="none" stroke="#9aa0ab" strokeWidth={0.08} strokeDasharray="0.6 0.4" className="pulse-dot" />}
        <text x={W / 2} y={-1.2} textAnchor="middle" fontSize={0.9} fill="#4a5160" style={{ fontFamily: 'var(--font-mono)' }}>
          {W} ft
        </text>
        <text x={-1.2} y={D / 2} textAnchor="middle" fontSize={0.9} fill="#4a5160" transform={`rotate(-90 -1.2 ${D / 2})`} style={{ fontFamily: 'var(--font-mono)' }}>
          {D} ft
        </text>
      </svg>
      <LiveCursors svg={svgRef} plot={plot} steps={steps} />
    </div>
  );
}
