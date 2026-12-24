import type { Rect } from '../schema';
import { EQUIPMENT_BY_ID } from './equipment';
import { chairRects, type Furnished, type PlacedItem } from './furnish';
import type { VenueLayout, VenueZone } from './layout';
import type { ZoneType } from './types';

/**
 * A venue floor as 3D pieces for the iso engine (app/components/iso/engine.tsx), and the build the
 * agents act out on it (docs/phase-3-hospitality-plan.md, 3b-1).
 *
 * Same local frame as the plan: feet, the guest road along the top (y = 0). Walls are cut away at
 * 4.5 ft so the rooms can be seen into; equipment stands at its real height (tall pieces are cut a
 * little above the walls), the hood hangs over the cooking line, tables have their chairs.
 *
 * The build: the layout agent marks out the rooms while the walls rise; then the equipment, seating
 * and parking agents work at the same time, each placing its items one after another. Every item
 * appears when its agent reaches it, so the order on screen is the order the agents placed them.
 */

type Colors = readonly [string, string, string];

/** The same shape as the engine's Block, so the scene can be drawn as it is. */
export interface SceneBlock {
  key: string;
  r: Rect;
  z0: number;
  z1: number;
  colors: Colors;
  start?: number;
  grow?: number;
  opacity?: number;
  title?: string;
  stroke?: string;
}

export type Crew = 'layout' | 'equipment' | 'seating' | 'parking';
export const CREWS: Record<Crew, { name: string; color: string }> = {
  layout: { name: 'Layout agent', color: '#2f5d8a' },
  equipment: { name: 'Equipment agent', color: '#b4532a' },
  seating: { name: 'Seating agent', color: '#3f7d4e' },
  parking: { name: 'Parking agent', color: '#7c4dbd' },
};

/** One thing an agent places: where it goes (plan point, top height) and when the agent reaches it. */
export interface BuildStep {
  crew: Crew;
  key: string;
  label: string;
  x: number;
  y: number;
  z: number;
  at: number;
}

export interface VenueScene {
  W: number;
  D: number;
  floors: {
    key: string;
    r: Rect;
    fill: string;
    start: number;
    stroke?: string;
  }[];
  blocks: SceneBlock[];
  steps: BuildStep[];
  /** Each agent's pace: first step, seconds per step, number of steps. */
  crews: { crew: Crew; t0: number; dt: number; n: number }[];
  labels: { key: string; x: number; y: number; z: number; text: string }[];
  /** Seconds until everything is in place. */
  duration: number;
}

export const WALL_H = 4.5;
const PIECE = 2; // wall pieces, ft: short enough to sort against what stands beside them

const WALL: Colors = ['#efe4d4', '#dccbb5', '#3b2f27'];
const GLASS: Colors = ['#bcd6da', '#a9c6cb', '#5b7a80'];
const RAIL: Colors = ['#c9d6d8', '#b6c5c8', '#6d7f83'];
const STEEL: Colors = ['#d3d6d8', '#c0c4c7', '#e8eaeb'];
const COOK: Colors = ['#c4c8cb', '#aeb3b7', '#3f4245'];
const COLD: Colors = ['#e2ecf0', '#cddbe1', '#f5f9fb'];
const HOOD: Colors = ['#b9bec2', '#a4aaae', '#d2d6d9'];
const WOOD: Colors = ['#a87c55', '#94694a', '#c19a72'];
const TOP: Colors = ['#b78b62', '#a37a54', '#d7b48a'];
const TOP_A: Colors = ['#5f86b3', '#4f74a0', '#8fb0d6']; // the accessible table
const CHAIR: Colors = ['#8f6a4a', '#7c5b3f', '#a98262'];
const STOOL: Colors = ['#5a4a3e', '#4b3d33', '#6e5c4e'];
const CAR: Colors = ['#7a4a35', '#683e2c', '#94604a'];
const CABIN: Colors = ['#9fb3bd', '#8aa0ab', '#4e5a66'];
const BIKE: Colors = ['#4f5b63', '#434e55', '#6b7780'];

/** Floor finishes by zone. */
const FLOOR: Partial<Record<ZoneType, string>> = {
  dining: '#e2cfae',
  private_dining: '#dcc6a2',
  bar: '#d8c09a',
  entrance: '#e6d8bf',
  waiting: '#e6d8bf',
  billing: '#e6d8bf',
  stair: '#d6ccbe',
  landing: '#e2cfae',
  fire_stair: '#d9c3b8',
  fire_exit: '#ead9cf',
  washroom_men: '#dde7e9',
  washroom_women: '#dde7e9',
  washroom_accessible: '#dde7e9',
  staff_toilet: '#dde7e9',
  parking: '#cdcdc6',
  drop_off: '#d6d1c7',
  outdoor_seating: '#cfdcbc',
  service_yard: '#d9d6cf',
  gas_bank: '#e5d0b6',
};
const floorFill = (z: VenueZone) => FLOOR[z.zone] ?? (z.group === 'kitchen' ? '#e8eae5' : z.group === 'back' ? '#dfe1db' : '#e6d8bf');

/** Rooms that open into each other with no wall: the guests' side of the front of house. */
const OPEN = new Set<ZoneType>(['dining', 'entrance', 'waiting', 'billing', 'bar', 'landing']);
/** Does a door belong between these two rooms? (Washrooms open only to the guests' side; kitchens to the back of house and the pass.) */
function doorBetween(a: VenueZone, b: VenueZone): boolean {
  const wash = (z: VenueZone) => z.zone.startsWith('washroom');
  // The fire stair opens only onto its own exit, and that only onto the dining room.
  const zs = [a.zone, b.zone];
  if (zs.includes('stair')) return zs.includes('landing');
  if (zs.includes('fire_stair')) return zs.includes('fire_exit');
  if (zs.includes('fire_exit')) return zs.includes('dining');
  if (wash(a) || wash(b)) return OPEN.has(a.zone) || OPEN.has(b.zone);
  if (a.zone === 'staff_toilet' || b.zone === 'staff_toilet') return a.group === 'back' && b.group === 'back';
  if (a.group === b.group) return true;
  const pair = new Set([a.group, b.group]);
  if (pair.has('kitchen') && pair.has('back')) return true;
  // Kitchen to dining only through the pass, the dish return or packing.
  const k = a.group === 'kitchen' ? a : b;
  const f = a.group === 'kitchen' ? b : a;
  if (pair.has('kitchen') && pair.has('front')) return ['pass', 'dishwash', 'packing'].includes(k.zone) && (OPEN.has(f.zone) || f.zone === 'rider_waiting');
  return pair.has('front') && (OPEN.has(a.zone) || OPEN.has(b.zone));
}

const r1 = (n: number) => Math.round(n * 100) / 100;
const centre = (r: Rect): [number, number] => [r.x + r.w / 2, r.y + r.h / 2];

/** Item heights: the inventory's, cut a little above the walls so the room stays readable (a walk-in shows its full box). */
function heightOf(it: PlacedItem): number {
  const x = EQUIPMENT_BY_ID.get(it.ref);
  const h = x?.h ?? 3;
  return x?.spot === 'room' ? Math.min(h, 7) : Math.min(h, 5.8);
}
function colorsOf(it: PlacedItem): Colors {
  if (it.hood) return COOK;
  if (/fridge|freezer|chiller|walk-in|cooler|ice|cold/i.test(it.name)) return COLD;
  if (/counter|bar|display|billing|pass/i.test(it.name) && !/steel/i.test(it.name)) return WOOD;
  return STEEL;
}

/** Spread a crew's steps over at most `span` seconds, at most `max` seconds a step. */
const pace = (n: number, max: number, span: number) => (n ? Math.min(max, span / n) : 0);

/** The 3D scene of one floor (0 ground, 1 the upper floor) and the agents' build on it. */
export function venueScene(L: VenueLayout, F: Furnished | null, floor: 0 | 1 = 0): VenueScene {
  const { W, D } = L.plot;
  const up = floor === 1 && !!L.upper;
  const onFloor = (f?: 1) => (f ?? 0) === (up ? 1 : 0);
  const B = L.building;
  const shell: Rect = up ? L.upper!.rect : B;
  const zones = L.zones.filter((z) => onFloor(z.floor) && (!up || !z.outside));
  const inside = zones.filter((z) => !z.outside);
  const floors: VenueScene['floors'] = [];
  const blocks: SceneBlock[] = [];
  const steps: BuildStep[] = [];

  // ── Floors: the site, then the rooms (the upper floor shows the ground floor's slab below).
  if (up) floors.push({ key: 'below', r: B, fill: '#e4ddd0', start: 0 });
  zones.forEach((z, i) =>
    floors.push({
      key: `f-${z.id}`,
      r: z,
      fill: floorFill(z),
      start: 0.05 + i * 0.01,
    }),
  );

  // ── The layout agent marks out each room in turn while the walls rise.
  const order = [...inside].sort((a, b) => a.y - b.y || a.x - b.x);
  const dtL = pace(order.length, 0.12, 1.1);
  order.forEach((z, i) => {
    const [x, y] = centre(z);
    steps.push({
      crew: 'layout',
      key: `l-${z.id}`,
      label: z.label,
      x,
      y,
      z: 0.2,
      at: 0.1 + i * dtL,
    });
  });
  const wallStart = (x: number, y: number) => 0.15 + ((x - shell.x) / Math.max(shell.w, 1)) * 0.5 + ((y - shell.y) / Math.max(shell.h, 1)) * 0.5;

  // ── Walls, on a 2 ft grid so the two sides of a shared wall make the same pieces.
  const seen = new Set<string>();
  const across = (z: VenueZone, o: 'h' | 'v', at: number, c: number, side: -1 | 1) => {
    const px = o === 'h' ? c : at + side * 0.3;
    const py = o === 'h' ? at + side * 0.3 : c;
    return inside.find((n) => n !== z && px > n.x && px < n.x + n.w && py > n.y && py < n.y + n.h);
  };
  const onShell = (o: 'h' | 'v', at: number) => (o === 'h' ? Math.abs(at - shell.y) < 0.2 || Math.abs(at - (shell.y + shell.h)) < 0.2 : Math.abs(at - shell.x) < 0.2 || Math.abs(at - (shell.x + shell.w)) < 0.2);
  const onBuilding = (o: 'h' | 'v', at: number) => (o === 'h' ? Math.abs(at - B.y) < 0.2 || Math.abs(at - (B.y + B.h)) < 0.2 : Math.abs(at - B.x) < 0.2 || Math.abs(at - (B.x + B.w)) < 0.2);
  // Outside doors (ground floor only), as gaps along the shell.
  const outerDoors = up ? [] : L.doors;
  const inOuterDoor = (o: 'h' | 'v', at: number, c: number) =>
    outerDoors.some((d) => {
      const h = d.edge === 'top' || d.edge === 'bottom';
      return h === (o === 'h') && Math.abs((h ? d.y : d.x) - at) < 0.5 && Math.abs((h ? d.x : d.y) - c) < d.width / 2;
    });
  const edge = (z: VenueZone, o: 'h' | 'v', at: number, from: number, to: number, side: -1 | 1) => {
    // Inside doors: a 3 ft gap in the middle of each shared stretch that should have a door.
    const gaps: [number, number][] = [];
    for (const n of inside) {
      if (n === z) continue;
      const touching = o === 'h' ? Math.abs((side < 0 ? n.y + n.h : n.y) - at) < 0.2 : Math.abs((side < 0 ? n.x + n.w : n.x) - at) < 0.2;
      if (!touching) continue;
      const a = Math.max(from, o === 'h' ? n.x : n.y);
      const b = Math.min(to, o === 'h' ? n.x + n.w : n.y + n.h);
      if (b - a >= 4 && !(OPEN.has(z.zone) && OPEN.has(n.zone)) && doorBetween(z, n)) gaps.push([(a + b) / 2 - 1.6, (a + b) / 2 + 1.6]);
    }
    const base = o === 'h' ? shell.x : shell.y;
    for (let k = Math.floor((from - base) / PIECE); base + k * PIECE < to - 0.05; k++) {
      const s = Math.max(from, base + k * PIECE);
      const e = Math.min(to, base + (k + 1) * PIECE);
      if (e - s < 0.05) continue;
      const c = (s + e) / 2;
      const id = `${o}:${Math.round(at * 10)}:${Math.round(s * 10)}:${Math.round(e * 10)}`;
      if (seen.has(id)) continue;
      const n = across(z, o, at, c, side);
      // Open plan between the guests' rooms; doors leave gaps.
      if (n && OPEN.has(z.zone) && OPEN.has(n.zone)) continue;
      if (gaps.some(([g0, g1]) => c > g0 && c < g1)) continue;
      const shellEdge = !n && onShell(o, at);
      if (shellEdge && inOuterDoor(o, at, c)) continue;
      if (!n && !shellEdge) continue; // an edge facing nothing inside the shell (the open side of a room on the site)
      seen.add(id);
      const th = shellEdge ? 0.5 : 0.35;
      const r: Rect = o === 'h' ? { x: s, y: at - th / 2, w: e - s, h: th } : { x: at - th / 2, y: s, w: th, h: e - s };
      const [cx, cy] = centre(r);
      const start = wallStart(cx, cy);
      if (shellEdge && up && L.upper!.kind === 'mezzanine' && !onBuilding(o, at)) {
        // The mezzanine's open edge: a glass railing.
        blocks.push({
          key: `w${id}`,
          r,
          z0: 0,
          z1: 3.2,
          colors: RAIL,
          start,
          grow: 0.5,
          opacity: 0.75,
        });
      } else if (shellEdge && !up && o === 'h' && Math.abs(at - B.y) < 0.2 && z.group === 'front') {
        // The shop front on the road: a low wall, then glass.
        blocks.push({
          key: `w${id}`,
          r,
          z0: 0,
          z1: 1.5,
          colors: WALL,
          start,
          grow: 0.5,
        });
        blocks.push({
          key: `w${id}g`,
          r,
          z0: 1.5,
          z1: WALL_H + 1,
          colors: GLASS,
          start: start + 0.1,
          grow: 0.5,
          opacity: 0.65,
        });
      } else
        blocks.push({
          key: `w${id}`,
          r,
          z0: 0,
          z1: WALL_H,
          colors: WALL,
          start,
          grow: 0.5,
        });
    }
  };
  for (const z of inside) {
    edge(z, 'h', z.y, z.x, z.x + z.w, -1);
    edge(z, 'h', z.y + z.h, z.x, z.x + z.w, 1);
    edge(z, 'v', z.x, z.y, z.y + z.h, -1);
    edge(z, 'v', z.x + z.w, z.y, z.y + z.h, 1);
  }

  // ── The agents' items.
  const items = (F?.items ?? []).filter((i) => onFloor(i.floor));
  const T0 = 1.3;
  const eq = items.filter((i) => i.kind === 'equipment');
  const seats = items.filter((i) => i.kind === 'table' || i.kind === 'stool');
  const park = items.filter((i) => i.kind === 'car' || i.kind === 'bike');
  const crews: VenueScene['crews'] = [{ crew: 'layout', t0: 0.1, dt: dtL, n: order.length }];
  const run = (crew: Crew, list: PlacedItem[], max: number, place: (it: PlacedItem, at: number, k: number) => number) => {
    const dt = pace(list.length, max, 5);
    crews.push({ crew, t0: T0, dt, n: list.length });
    list.forEach((it, k) => {
      const at = T0 + k * dt;
      const top = place(it, at + dt * 0.45, k);
      const [x, y] = centre(it);
      steps.push({
        crew,
        key: `${crew}-${it.id}`,
        label: it.name,
        x,
        y,
        z: top,
        at,
      });
    });
  };
  run('equipment', eq, 0.3, (it, s) => {
    const h = heightOf(it);
    blocks.push({
      key: `e-${it.id}`,
      r: it,
      z0: 0,
      z1: h,
      colors: colorsOf(it),
      start: s,
      grow: 0.35,
      title: `${it.name} (${it.w} × ${it.h} ft)`,
      stroke: '#7d8a82',
    });
    return h;
  });
  run('seating', seats, 0.16, (it, s) => {
    if (it.kind === 'stool') {
      blocks.push({
        key: `s-${it.id}`,
        r: it,
        z0: 0,
        z1: 2.4,
        colors: STOOL,
        start: s,
        grow: 0.3,
        title: 'Bar stool',
      });
      return 2.4;
    }
    const top = it.top ?? it;
    const [cx, cy] = centre(top);
    blocks.push({
      key: `t-${it.id}p`,
      r: { x: cx - 0.25, y: cy - 0.25, w: 0.5, h: 0.5 },
      z0: 0,
      z1: 2.3,
      colors: CHAIR,
      start: s,
      grow: 0.3,
    });
    blocks.push({
      key: `t-${it.id}`,
      r: top,
      z0: 2.3,
      z1: 2.5,
      colors: it.accessible ? TOP_A : TOP,
      start: s + 0.1,
      grow: 0.2,
      title: `${it.name}${it.seats ? ` · ${it.seats} seats` : ''}`,
    });
    chairRects(it).forEach((c, j) =>
      blocks.push({
        key: `t-${it.id}c${j}`,
        r: c,
        z0: 0,
        z1: 1.5,
        colors: CHAIR,
        start: s + 0.15,
        grow: 0.25,
      }),
    );
    return 2.5;
  });
  run('parking', park, 0.12, (it, s) => {
    if (it.kind === 'bike') {
      const r = {
        x: it.x + it.w * 0.3,
        y: it.y + it.h * 0.15,
        w: it.w * 0.4,
        h: it.h * 0.7,
      };
      blocks.push({
        key: `p-${it.id}`,
        r,
        z0: 0,
        z1: 3,
        colors: BIKE,
        start: s,
        grow: 0.3,
        title: 'Two-wheeler bay',
      });
      return 3;
    }
    const long = it.h > it.w;
    const body = long
      ? {
          x: it.x + it.w * 0.16,
          y: it.y + it.h * 0.1,
          w: it.w * 0.68,
          h: it.h * 0.8,
        }
      : {
          x: it.x + it.w * 0.1,
          y: it.y + it.h * 0.16,
          w: it.w * 0.8,
          h: it.h * 0.68,
        };
    const cab = long
      ? {
          x: body.x + body.w * 0.08,
          y: body.y + body.h * 0.25,
          w: body.w * 0.84,
          h: body.h * 0.45,
        }
      : {
          x: body.x + body.w * 0.25,
          y: body.y + body.h * 0.08,
          w: body.w * 0.45,
          h: body.h * 0.84,
        };
    blocks.push({
      key: `p-${it.id}`,
      r: body,
      z0: 0.4,
      z1: 2.3,
      colors: CAR,
      start: s,
      grow: 0.35,
      title: 'Car bay',
    });
    blocks.push({
      key: `p-${it.id}c`,
      r: cab,
      z0: 2.3,
      z1: 3.9,
      colors: CABIN,
      start: s + 0.15,
      grow: 0.3,
    });
    return 3.9;
  });
  // Bay markings on the ground.
  for (const it of park)
    floors.push({
      key: `bay-${it.id}`,
      r: it,
      fill: '#d9d9d2',
      start: 1,
      stroke: '#f4f4ef',
    });

  // The hood hangs over the cooking line once the line is in.
  const lineDone = Math.max(T0, ...steps.filter((s) => s.crew === 'equipment' && eq.find((i) => `equipment-${i.id}` === s.key)?.hood).map((s) => s.at)) + 0.5;
  if (!up)
    (F?.hoods ?? []).forEach((h, i) =>
      blocks.push({
        key: `hood${i}`,
        r: h,
        z0: 6.4,
        z1: 7.3,
        colors: HOOD,
        start: lineDone,
        grow: 0.4,
        opacity: 0.6,
        title: 'Exhaust hood over the cooking line',
        stroke: '#7d8a82',
      }),
    );

  const ends = crews.map((c) => c.t0 + c.n * c.dt);
  const duration = r1(Math.max(2.2, ...ends) + 0.9);

  // Room names, once the agents are done: the big rooms, and the dining room once.
  const named = new Set<string>();
  const labels = inside
    .filter((z) => z.w * z.h >= 60 && Math.min(z.w, z.h) >= 6 && !(z.zone === 'dining' && named.has('dining')) && (named.add(z.zone), true))
    .map((z) => {
      const [x, y] = centre(z);
      return {
        key: `lb-${z.id}`,
        x,
        y,
        z: WALL_H + 2.5,
        text: z.label.toUpperCase(),
      };
    });
  for (const z of zones.filter((q) => q.outside && q.w * q.h >= 120)) {
    const [x, y] = centre(z);
    labels.push({
      key: `lb-${z.id}`,
      x,
      y,
      z: 0.5,
      text: z.label.toUpperCase(),
    });
  }

  return { W, D, floors, blocks, steps, crews, labels, duration };
}

/** Where an agent is at time t: moving to its next item, or done. */
export function crewAt(
  scene: VenueScene,
  crew: Crew,
  t: number,
): {
  x: number;
  y: number;
  z: number;
  label: string;
  i: number;
  n: number;
  done: boolean;
} | null {
  const c = scene.crews.find((q) => q.crew === crew);
  if (!c || !c.n) return null;
  const list = scene.steps.filter((s) => s.crew === crew);
  if (t < c.t0) return { ...pick(list[0]), i: 0, n: c.n, done: false };
  const k = Math.floor((t - c.t0) / c.dt);
  if (k >= c.n) return { ...pick(list[c.n - 1]), i: c.n, n: c.n, done: true };
  const cur = list[k];
  const prev = list[Math.max(0, k - 1)];
  // Travel over the first 45% of the step, then place.
  const f = Math.min(1, (t - c.t0 - k * c.dt) / c.dt / 0.45);
  const e = 1 - Math.pow(1 - f, 3);
  return {
    x: prev.x + (cur.x - prev.x) * e,
    y: prev.y + (cur.y - prev.y) * e,
    z: prev.z + (cur.z - prev.z) * e,
    label: cur.label,
    i: k + 1,
    n: c.n,
    done: false,
  };
}
const pick = (s: BuildStep) => ({ x: s.x, y: s.y, z: s.z, label: s.label });
