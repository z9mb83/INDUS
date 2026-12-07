/**
 * Live search feed: what the solvers actually try, sent to the browser as it happens.
 *
 * A solver reports every candidate it builds (or skips) to a watcher. The watcher
 * forwards each new leader and a regular sample of the rest as `attempt` events,
 * and ends with a `tally` of everything tried, so the canvas shows the real search
 * rather than an animation of the finished answer.
 */

export interface Shape {
  k: string; // 'tower', 'park', 'club', or 'room:<type>'
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Attempt {
  round: number; // 1 for the first search, 2 after the review agent's fixes
  n: number; // position in the search, counting skipped candidates
  label: string;
  shapes: Shape[];
  score: number;
  ok: boolean; // passes every hard check
  why: string[]; // checks it fails
  best: boolean; // leads the search so far
  title?: string; // a search other than the site layout, e.g. "Flat plan · 2BHK"
  frame?: Frame; // its drawing area when it is not the land
}

export interface Frame {
  W: number;
  D: number;
  unit: 'm' | 'ft';
  road: 'N' | 'E' | 'S' | 'W';
}

export interface Tally {
  round: number;
  tried: number;
  built: number; // candidates that fitted and were scored
  passed: number; // of those, how many pass every hard check
  rejected: [string, number][]; // reason, count; most common first
  ms: number;
  title?: string;
}

export type SearchEvent = { type: 'attempt'; a: Attempt } | { type: 'tally'; t: Tally };

export interface Watch {
  /** A candidate that was built and scored. `rank` orders candidates exactly as the solver does. */
  tried(label: string, shapes: Shape[], score: number, rank: number, why: string[]): void;
  /** A candidate abandoned before it could be built. */
  skip(reason: string): void;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export function watcher(emit: (e: SearchEvent) => void, round: number, every = 6, meta: { title?: string; frame?: Frame } = {}): Watch & { done(): Tally } {
  let n = 0;
  let built = 0;
  let passed = 0;
  let lead = -Infinity;
  const rejected = new Map<string, number>();
  const t0 = performance.now();
  const bump = (r: string) => rejected.set(r, (rejected.get(r) ?? 0) + 1);
  return {
    skip(reason) {
      n++;
      bump(reason);
    },
    tried(label, shapes, score, rank, why) {
      n++;
      built++;
      const ok = why.length === 0;
      if (ok) passed++;
      else bump(why[0]);
      const best = rank > lead;
      if (best) lead = rank;
      if (best || built % every === 0)
        emit({ type: 'attempt', a: { round, n, label, shapes: shapes.map((s) => ({ k: s.k, x: r1(s.x), y: r1(s.y), w: r1(s.w), h: r1(s.h) })), score: Math.round(score), ok, why, best, ...meta } });
    },
    done() {
      const t: Tally = { round, tried: n, built, passed, rejected: [...rejected].sort((a, b) => b[1] - a[1]), ms: Math.round(performance.now() - t0), title: meta.title };
      emit({ type: 'tally', t });
      return t;
    },
  };
}
