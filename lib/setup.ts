import type { Requirements } from './schema';
import { describeBalcony, readBalcony } from './agents/balcony-wish';
import { parseHeuristic } from './agents/heuristic';

/** The setup questions' answers, and turning them into a brief and back. */

export type Extra = 'pooja' | 'study' | 'store' | 'utility';
export interface Setup {
  width: number;
  depth: number;
  roadSide: 'N' | 'E' | 'S' | 'W';
  floors: number;
  bhk: number;
  extras: Extra[];
  cars: number;
  lawn: 'none' | 'small' | 'big';
  balcony?: 'none' | 'one' | 'all'; // upstairs, on the road side; missing on plans saved before homes had them
  notes: string;
}

export const DEFAULT_SETUP: Setup = { width: 30, depth: 40, roadSide: 'E', floors: 1, bhk: 2, extras: [], cars: 1, lawn: 'small', notes: '' };

export const EXTRA_LABEL: Record<Extra, string> = { pooja: 'Pooja room', study: 'Study', store: 'Store room', utility: 'Utility' };
export const SIDE_NAME = { N: 'north', E: 'east', S: 'south', W: 'west' } as const;

/** The brief the agents read. Plot size and facing also go as form fields; the text carries rooms, parking, lawn and notes. */
export function briefFrom(s: Setup): string {
  const extras = s.extras.map((e) => EXTRA_LABEL[e].toLowerCase());
  const withExtras = extras.length ? ` with ${extras.length > 1 ? `${extras.slice(0, -1).join(', ')} and ${extras.at(-1)}` : extras[0]}` : '';
  const floors = s.floors > 1 ? `, G+${s.floors - 1}` : '';
  const parking = s.cars ? `${s.cars} car parking` : 'no car parking';
  const lawn = s.lawn === 'none' ? 'no lawn' : `${s.lawn} lawn`;
  // Details in the notes ("balcony off the master bedroom") say it better than the plain choice.
  const balcony = s.floors < 2 || !s.balcony || s.balcony === 'none' || /balcon/i.test(s.notes) ? '' : s.balcony === 'one' ? ', a balcony' : ', balconies';
  const n = s.notes.trim();
  const notes = n ? `. ${n[0].toUpperCase()}${n.slice(1)}` : '';
  return `${s.width}x${s.depth} ${SIDE_NAME[s.roadSide]}-facing ${s.bhk}BHK${floors}${withExtras}, ${parking}, ${lawn}${balcony}${notes}`;
}

/** Answers that would give back an existing plan, for editing plans made before the setup questions existed. */
export function setupFromRequirements(req: Requirements, said = ''): Setup {
  // One balcony or all of them is a choice in the steps; anything more exact is kept in words.
  const b = req.balcony;
  const plain = !b || (!b.rooms && !b.sides && b.depth === 4 && (!b.count || b.count === 1));
  const notes = plain || /balcon/i.test(said) ? said : [said, describeBalcony(b)].filter(Boolean).join(', ');
  const has = (t: string) => req.rooms.some((r) => r.type === t);
  return {
    width: req.plot.width,
    depth: req.plot.depth,
    roadSide: req.plot.roadSide,
    floors: req.plot.floors,
    bhk: Math.max(1, Math.min(5, req.rooms.filter((r) => r.type === 'bedroom' || r.type === 'master_bedroom').length)),
    extras: (['pooja', 'study', 'store', 'utility'] as Extra[]).filter((e) => has(e)),
    cars: req.parkingCars,
    lawn: req.lawn === 'none' ? 'none' : req.lawn === 'large' ? 'big' : 'small',
    balcony: !b || !plain ? 'none' : b.count ? 'one' : 'all',
    notes,
  };
}

/**
 * Answers from a free-text prompt (the landing page examples): sizes, facing, rooms, parking and lawn fill the steps,
 * and only the parts the steps cannot hold (directions, adjacency, "attached", ...) stay as notes.
 */
export function setupFromPrompt(prompt: string, base: Setup = DEFAULT_SETUP): Setup {
  const req = parseHeuristic(prompt, { plot: { width: base.width, depth: base.depth, roadSide: base.roadSide, floors: base.floors }, vastu: 'off' });
  const covered = /\d+\s*[x×]\s*\d+|facing|bhk|parking|lawn|duplex|g\s*\+\s*\d|\bfloors?\b|pooja|study|store|utility/i;
  const keep = /separate|next to|away|near|attached|\bin (the )?(north|south|east|west)|corner|beside|facing the/i;
  const notes = readBalcony(prompt)
    .rest.split(/[,.;]+/)
    .map((x) => x.trim())
    .filter((x) => x && (!covered.test(x) || keep.test(x)))
    .join(', ');
  return setupFromRequirements(req, notes);
}
