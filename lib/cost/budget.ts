import type { Layout } from '../schema';
import { roofLevel } from '../solver/roof';
import { estimate, QUALITIES, type ItemId, type Prices, type Quality } from './estimate';

/**
 * Whether a home fits what its owner can spend, and what would bring it down. Every saving is the same
 * estimate worked out again for the changed home, not a rule of thumb.
 */
export const MAX_BUDGET = 1e10;

/** "60", "60 lakh", "1.2 cr" or "₹60,00,000" in rupees; a small number alone means lakh. Null when it is not clear. */
export function parseBudget(text: string): number | null {
  const m = /^(?:₹|rs\.?|inr)?(\d+(?:\.\d+)?|\.\d+)(l|lac|lacs|lakh|lakhs|cr|crore|crores)?$/.exec(text.toLowerCase().replace(/[\s,]/g, ''));
  if (!m) return null;
  const n = Number(m[1]);
  // 1,000 to 99,999 alone could be anything.
  const unit = m[2] ? (m[2].startsWith('c') ? 1e7 : 1e5) : n < 1000 ? 1e5 : n >= 1e5 ? 1 : 0;
  const v = Math.round(n * unit);
  return v > 0 && v <= MAX_BUDGET ? v : null;
}

/** For the box: the amount as people say it. */
export const sayBudget = (n: number) => (n >= 1e7 ? `${+(n / 1e7).toFixed(4)} crore` : `${+(n / 1e5).toFixed(3)} lakh`);

export interface Saving {
  id: Quality | 'floor' | 'balconies' | 'outside';
  label: string;
  note?: string;
  saves: number;
  /** Enough on its own to bring the estimate inside the budget. */
  enough: boolean;
}
export interface Verdict {
  /** 'fits': even the high end is inside; 'tight': the estimate is, the high end is not; 'over': the estimate is not. */
  state: 'fits' | 'tight' | 'over';
  /** Budget less the estimate. */
  left: number;
  /** Largest first; empty unless over. */
  savings: Saving[];
  /** The estimate with every saving at once. */
  lowest: number;
}

const OUTSIDE: ItemId[] = ['boundary', 'gate', 'paving', 'lawn'];
type Case = { l: Layout; p: Prices };

/** Without its top floor of rooms. */
const lessFloor = ({ l, p }: Case): Case => ({ p, l: { ...l, floors: l.floors.slice(0, roofLevel(l) - 1) } });
/** Without balconies: their sliding doors become windows. */
const lessBalconies = ({ l, p }: Case): Case => ({
  p,
  l: {
    ...l,
    floors: l.floors.map((f) => ({
      ...f,
      balconies: [],
      doors: f.doors.filter((d) => d.kind !== 'sliding'),
      windows: [
        ...f.windows,
        ...f.doors.filter((d) => d.kind === 'sliding').map((d) => ({ x: d.x, y: d.y, orientation: d.orientation, width: Math.min(5, d.width), roomId: d.into ?? '', kind: 'window' as const, outward: 1 as const })),
      ],
    })),
  },
});
const lessOutside = ({ l, p }: Case): Case => ({ l, p: { ...p, own: { ...p.own, ...Object.fromEntries(OUTSIDE.map((id) => [id, 0])) } } });
const total = ({ l, p }: Case) => estimate(l, p).total;

export function checkBudget(l: Layout, p: Prices, budget: number): Verdict {
  const now: Case = { l, p };
  const e = estimate(l, p);
  const left = budget - e.total;
  if (left >= 0) return { state: e.high <= budget ? 'fits' : 'tight', left, savings: [], lowest: e.total };

  const savings: Saving[] = [];
  const steps: ((c: Case) => Case)[] = [];
  const offer = (id: Saving['id'], label: string, change: (c: Case) => Case, note?: string) => {
    const t = total(change(now));
    const saves = e.total - t;
    if (saves < e.total * 0.005) return; // not worth a line
    savings.push({ id, label, note, saves, enough: t <= budget });
    steps.push(change);
  };
  // The simplest finish comes last, so that it is the one in the total of everything.
  for (const quality of QUALITIES.slice(0, QUALITIES.indexOf(p.quality)).reverse()) offer(quality, `${quality === 'basic' ? 'Basic' : 'Standard'} finish`, (c) => ({ ...c, p: { ...c.p, quality } }));
  const level = roofLevel(l);
  if (level > 1) {
    const rooms = l.floors[level - 1].rooms.filter((r) => r.type !== 'staircase' && r.type !== 'hallway').map((r) => r.label);
    offer('floor', `Leave floor ${level - 1} for later`, lessFloor, rooms.length ? `You would do without: ${rooms.join(', ')}.` : undefined);
  }
  if (l.floors.slice(0, level).some((f) => f.balconies?.length)) offer('balconies', 'No balconies', lessBalconies, 'Windows instead of the sliding doors.');
  offer('outside', 'Do the outside work later', lessOutside, 'Boundary wall, gate, paving and lawn.');
  return { state: 'over', left, savings: savings.sort((a, b) => b.saves - a.saves), lowest: total(steps.reduce((c, f) => f(c), now)) };
}
