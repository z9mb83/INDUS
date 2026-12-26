import type { Door, Layout, Window } from '../schema';
import { isRoof, isTerrace, roofOf } from './roof';

/**
 * The doors and windows of a home as a builder lists them: openings of the same type and size share a
 * mark (D1, W2...), which is written on the plans, and the list counts them floor by floor.
 */
/** Usual heights in feet; the plan itself only fixes widths. All tops line up with the lintel. */
export const LINTEL = 7;
export const SILL = { window: 2.5, ventilator: 5 } as const;

export interface OpeningType {
  mark: string;
  type: string;
  width: number;
  height: number;
  /** Height of the bottom above the floor; doors have none. */
  sill?: number;
  /** How many on each level, in the order of `levels`. */
  counts: number[];
  total: number;
  rooms: string[];
}

export interface Openings {
  levels: string[];
  types: OpeningType[];
  /** The mark of every door and window, by level, in the plan's own order; the last level can be the roof. */
  marks: { doors: string[]; windows: string[] }[];
}

const TYPES = [
  ['main', 'D', 'Main door'],
  ['outside', 'D', 'Outside door'],
  ['inside', 'D', 'Inside door'],
  ['bath', 'D', 'Bathroom door'],
  ['terrace', 'D', 'Terrace door'],
  ['sliding', 'SD', 'Sliding glass door'],
  ['opening', 'O', 'Opening, no door'],
  ['window', 'W', 'Window'],
  ['ventilator', 'V', 'Ventilator'],
] as const;
type Kind = (typeof TYPES)[number][0];

export function openingsOf(l: Layout): Openings {
  const n = l.floors.length + (l.floors.some((_, i) => isTerrace(l, i)) ? 0 : 1);
  const rooms = new Map(l.floors.flatMap((f) => f.rooms.map((r) => [r.id, r] as const)));
  const kindOf = (d: Door): Kind => {
    if (d.kind === 'sliding' || d.kind === 'opening') return d.kind;
    if (d.main) return 'main';
    if (d.external) return 'outside';
    const into = rooms.get(d.into ?? '')?.type;
    return into === 'bathroom' || into === 'toilet' ? 'bath' : 'inside';
  };
  // To the inch: that is how they are made, and what the drawings say.
  const keyOf = (kind: Kind, width: number, leaves: string) => `${kind}|${Math.round(width * 12)}|${leaves}`;
  const doorKey = (d: Door) => keyOf(kindOf(d), d.width, d.kind === 'double' ? 'double' : '');
  const windowKey = (w: Window) => keyOf(w.kind, w.width, '');

  const level = Array.from({ length: n }, (_, i) => {
    if (isRoof(l, i)) {
      const door = roofOf(l).stair?.door;
      return { name: 'Roof', doors: door ? [{ key: keyOf('terrace', door.width, ''), room: 'Stair Room' }] : [], windows: [] };
    }
    const f = l.floors[i];
    const label = (id?: string) => rooms.get(id ?? '')?.label;
    return {
      name: i === 0 ? 'Ground' : `Floor ${i}`,
      doors: f.doors.map((d) => ({ key: doorKey(d), room: label(d.into) })),
      windows: f.windows.map((w) => ({ key: windowKey(w), room: label(w.roomId) })),
    };
  });

  const order = (key: string) => {
    const [kind, inches] = key.split('|');
    return TYPES.findIndex((t) => t[0] === kind) * 10000 - Number(inches);
  };
  const keys = [...new Set(level.flatMap((v) => [...v.doors, ...v.windows].map((x) => x.key)))].sort((a, b) => order(a) - order(b) || a.localeCompare(b));
  const used: Record<string, number> = {};
  const mark = new Map<string, string>();
  const types = keys.map((key): OpeningType => {
    const [kind, inches, leaves] = key.split('|');
    const [, letter, name] = TYPES.find((t) => t[0] === kind)!;
    used[letter] = (used[letter] ?? 0) + 1;
    mark.set(key, `${letter}${used[letter]}`);
    const sill = kind === 'window' || kind === 'ventilator' ? SILL[kind] : undefined;
    const counts = level.map((v) => [...v.doors, ...v.windows].filter((x) => x.key === key).length);
    return {
      mark: mark.get(key)!,
      type: leaves ? `${name}, two leaves` : name,
      width: Number(inches) / 12,
      height: LINTEL - (sill ?? 0),
      sill,
      counts,
      total: counts.reduce((a, b) => a + b, 0),
      rooms: [...new Set(level.flatMap((v) => [...v.doors, ...v.windows].filter((x) => x.key === key).flatMap((x) => x.room ?? [])))],
    };
  });
  const of = (xs: { key: string }[]) => xs.map((x) => mark.get(x.key)!);
  return { levels: level.map((v) => v.name), types, marks: level.map((v) => ({ doors: of(v.doors), windows: of(v.windows) })) };
}

/**
 * Where the mark of a door or window is written: in the door's sweep, which is kept free, or outside the
 * window. In an opening it stands on the wall line, but before a stair, clear of its UP and DN.
 */
export const markSpot = (o: Door | Window): [number, number] => {
  const inOpening = 'into' in o && o.into?.startsWith('staircase') ? -0.8 : 0;
  const off = 'outward' in o ? o.outward * 0.85 : o.swing * (o.kind === 'opening' ? inOpening : o.external ? 1.6 : 1.05);
  return o.orientation === 'h' ? [o.x, o.y + off] : [o.x + off, o.y];
};

/** The list as a spreadsheet file. */
export function openingsCsv({ levels, types }: Openings): string {
  const cell = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const mm = (ft: number) => Math.round(ft * 304.8);
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const rows = [
    ['Mark', 'Type', 'Width (ft)', 'Height (ft)', 'Sill (ft)', 'Width (mm)', 'Height (mm)', 'Sill (mm)', ...levels, 'Total', 'Rooms'],
    ...types.map((t) => [t.mark, t.type, r2(t.width), r2(t.height), t.sill ?? '', mm(t.width), mm(t.height), t.sill === undefined ? '' : mm(t.sill), ...t.counts, t.total, t.rooms.join(', ')]),
    [],
    ['Sizes are of the openings in the wall. Heights are usual ones, not planned: confirm before ordering.'],
  ];
  return `\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
