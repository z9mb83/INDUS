'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Star, X } from 'lucide-react';
import type { Attempt, Shape, Tally } from '@/lib/search';
import { ROOM_DEFAULTS } from '@/lib/solver/rules';

/**
 * The real search, drawn as it comes in from the server.
 *
 * Every outline on this canvas is a layout the solver actually built and scored: the
 * leader so far is filled in, the one being looked at is outlined (red when it breaks
 * a rule), and the last few fade behind it. Nothing is drawn from the final answer.
 * The solver works far faster than the eye, so attempts are shown one after another
 * at a readable pace; the counters are the real ones.
 */

const ZONE_FILL: Record<string, string> = { public: '#f3e7d4', private: '#e4ebf2', service: '#e5ebe1', circulation: '#eeece6' };
const INK = '#1a1f2e';
const ERR = '#b4442f';

function fillOf(k: string) {
  if (k === 'tower') return '#d9e2ec';
  if (k === 'park') return '#dfe9d6';
  if (k === 'club') return '#efe3d0';
  if (k === 'shop') return '#eedfe8';
  const t = k.slice(5) as keyof typeof ROOM_DEFAULTS;
  return ZONE_FILL[ROOM_DEFAULTS[t]?.zone ?? 'circulation'] ?? '#eeece6';
}

export interface LiveSearchProps {
  W: number;
  D: number;
  unit: 'm' | 'ft';
  road: 'N' | 'E' | 'S' | 'W';
  attempts: Attempt[];
  tallies: Tally[];
  /** What the agents are doing right now, from the trace. */
  status?: string;
  /** The server has sent its final result. */
  finished: boolean;
  /** Called once every received attempt has been shown and the result is in. */
  onCaughtUp?: () => void;
}

export default function LiveSearch({ W, D, unit, road, attempts, tallies, status, finished, onCaughtUp }: LiveSearchProps) {
  const [shown, setShown] = useState(0);
  const called = useRef(false);

  // Step through what has arrived; faster when there is a backlog, so the canvas never lags far behind.
  useEffect(() => {
    if (shown >= attempts.length) return;
    const backlog = attempts.length - shown;
    // Once the agents are done, catch up in about a second and a half rather than replaying every step.
    const step = finished ? Math.max(1, Math.ceil(backlog / 35)) : 1;
    const delay = finished ? 40 : Math.max(35, Math.min(170, 2600 / backlog));
    const t = setTimeout(() => setShown((s) => Math.min(attempts.length, s + step)), delay);
    return () => clearTimeout(t);
  }, [shown, attempts.length, finished]);

  useEffect(() => {
    if (!finished || shown < attempts.length || called.current) return;
    const t = setTimeout(() => {
      called.current = true;
      onCaughtUp?.();
    }, 900);
    return () => clearTimeout(t);
  }, [finished, shown, attempts.length, onCaughtUp]);

  const seen = attempts.slice(0, shown);
  const last = seen[seen.length - 1];
  const round = last?.round ?? 1;
  const leader = [...seen].reverse().find((a) => a.best && a.round === round);
  const tally = tallies.find((t) => t.round === round);
  // A flat-plan search draws in the flat's own frame.
  const frame = last?.frame ?? { W, D, unit, road };
  const caughtUp = shown >= attempts.length;
  const roundDone = !!tally && caughtUp;
  // Once a round is fully shown, only its winner stays on the canvas.
  const cur = roundDone ? leader : last;
  const trail = roundDone ? [] : seen.slice(-5, -1).filter((a) => a !== leader && a.round === round);

  const FW = frame.W;
  const FD = frame.D;
  const pad = Math.max(FW, FD) * 0.08;
  const fs = Math.max(FW, FD) / 55;
  const sw = Math.max(FW, FD) / 400;
  const roadW = pad * 0.55;
  const roadBox = { N: { x: -pad, y: -roadW - sw * 4, w: FW + 2 * pad, h: roadW }, S: { x: -pad, y: FD + sw * 4, w: FW + 2 * pad, h: roadW }, E: { x: FW + sw * 4, y: -pad, w: roadW, h: FD + 2 * pad }, W: { x: -roadW - sw * 4, y: -pad, w: roadW, h: FD + 2 * pad } }[frame.road];

  const shapes = (list: Shape[], mode: 'lead' | 'cur' | 'trail', a: Attempt, o = 1) =>
    list.map((s, i) => (
      <rect
        key={i}
        x={s.x}
        y={s.y}
        width={s.w}
        height={s.h}
        fill={mode === 'lead' ? fillOf(s.k) : 'none'}
        stroke={mode === 'lead' ? INK : a.ok ? INK : ERR}
        strokeWidth={mode === 'lead' ? sw * 1.2 : sw * 1.6}
        strokeDasharray={mode === 'trail' ? `${sw * 4} ${sw * 3}` : undefined}
        opacity={o}
      />
    ));

  return (
    <div className="relative h-full w-full">
      <svg viewBox={`${-pad} ${-pad} ${FW + 2 * pad} ${FD + 2 * pad}`} className="h-full w-full p-4" style={{ fontFamily: 'var(--font-sans)' }}>
        <rect {...{ x: roadBox.x, y: roadBox.y, width: roadBox.w, height: roadBox.h }} fill="#e8e5dc" />
        <rect x={0} y={0} width={FW} height={FD} fill="#fbfaf6" stroke={INK} strokeWidth={sw * 1.4} strokeDasharray={`${sw * 8} ${sw * 3}`} />
        <text x={FW / 2} y={FD + pad * 0.6} textAnchor="middle" fontSize={fs * 0.8} fill="#4a5160" style={{ fontFamily: 'var(--font-mono)' }}>
          {FW} × {FD} {frame.unit} · {last?.frame ? 'entrance from the corridor on the' : 'road on the'} {({ N: 'north', E: 'east', S: 'south', W: 'west' } as const)[frame.road]}
        </text>
        {trail.map((a, i) => (
          <g key={`t${a.n}`}>{shapes(a.shapes, 'trail', a, 0.12 + i * 0.07)}</g>
        ))}
        {leader && <g className="transition-opacity">{shapes(leader.shapes, 'lead', leader, cur === leader ? 1 : 0.85)}</g>}
        {cur && cur !== leader && <g>{shapes(cur.shapes, 'cur', cur)}</g>}
      </svg>

      {/* What is on the canvas right now */}
      <div className="pointer-events-none absolute left-3 top-3 w-[min(22rem,calc(100%-1.5rem))] space-y-2">
        <div className="panel px-3.5 py-2.5 text-sm">
          <p className="kicker">{last?.title ?? (round > 1 ? 'Search, round 2 · after the review fixes' : 'Live search')}</p>
          {cur ? (
            <>
              <p className="mt-1 font-mono text-xs text-ink-3">
                {roundDone ? 'chosen: ' : ''}layout {cur.n}
                {tally ? ` of ${tally.tried}` : ''}
              </p>
              <p className="mt-0.5 font-medium text-ink">{cur.label}</p>
              <p className={`mt-1 flex items-center gap-1.5 text-xs ${cur.ok ? 'text-ink-2' : 'text-err'}`}>
                {cur.best || roundDone ? <Star className="h-3.5 w-3.5 text-accent" /> : cur.ok ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
                {roundDone ? `Best of ${tally!.tried} · score ${cur.score}` : cur.best ? `New best so far · score ${cur.score}` : cur.ok ? `Passes the rules · score ${cur.score}, not better` : `Rejected: ${cur.why.slice(0, 2).join(', ')}`}
              </p>
            </>
          ) : (
            <p className="mt-1 text-ink-2">{status || 'Starting the agents'}…</p>
          )}
        </div>
        {leader && cur !== leader && (
          <p className="panel px-3 py-1.5 text-xs text-ink-2">
            <span className="font-medium text-ink">Leading:</span> {leader.label} · score {leader.score}
          </p>
        )}
      </div>

      {finished && !caughtUp && onCaughtUp && (
        <button onClick={() => { called.current = true; onCaughtUp(); }} className="absolute bottom-60 left-1/2 whitespace-nowrap md:bottom-16 -translate-x-1/2 rounded-full bg-ink px-4 py-1.5 text-xs font-medium text-paper shadow-lg hover:bg-ink/90">
          Show the result
        </button>
      )}

      {/* Real numbers for the finished round */}
      {(roundDone || (caughtUp && cur && !finished && status)) && (
        <div className="pointer-events-none absolute bottom-32 left-3 right-3 flex justify-center md:bottom-3">
          <p className="panel fade-in max-w-2xl px-3.5 py-2 text-center text-xs text-ink-2">
            {tally ? (
              <>
                Tried <b className="text-ink">{tally.tried}</b> layouts in {tally.ms < 1000 ? `${tally.ms} ms` : `${(tally.ms / 1000).toFixed(1)} s`}: {tally.built} could be built, {tally.passed} passed every rule
                {tally.rejected[0] ? `; most often rejected for ${tally.rejected[0][0]} (${tally.rejected[0][1]})` : ''}. Shown here {seen.filter((a) => a.round === round).length} of them, slowed down to follow.
              </>
            ) : null}
            {caughtUp && !finished && status ? <span className="block text-ink-3">{status}…</span> : null}
          </p>
        </div>
      )}
    </div>
  );
}
