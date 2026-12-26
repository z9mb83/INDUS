import type { Door, FloorPlan, Furniture, Layout, Rect, Window } from '../schema';
import { CATALOG_BY_ID } from '../catalog/items';
import { WALL } from '../schema';
import { interior } from '../solver/furniture';
import { plotSize } from '../solver/geometry';
import { markSpot, openingsOf } from '../solver/openings';
import { isRoof, PARAPET, roofOf } from '../solver/roof';

/**
 * DXF (AutoCAD R12, ASCII) export of one floor, or of a home's roof (the floor one past the last). R12 is the most widely readable flavour:
 * AutoCAD, LibreCAD, DraftSight, QCAD, BricsCAD, FreeCAD and online viewers all open it.
 *
 * Units: 'in' draws 1 unit = 1 inch with architectural units ($LUNITS 4), so CAD shows 12'-4";
 * 'mm' draws 1 unit = 1 millimetre. The plan's own coordinates are feet, x east, y south;
 * DXF has y north, so y is flipped.
 *
 * Walls are drawn as their two faces, cut at every door and window with jamb lines, the way
 * a draughtsman draws them; doors get leaf lines and swing arcs, windows glazing lines.
 */
export type DxfUnits = 'in' | 'mm';

const LAYERS: [name: string, color: number, ltype: string][] = [
  ['A-PLOT', 8, 'DASHDOT'],
  ['A-ROAD', 8, 'CONTINUOUS'],
  ['A-SITE', 3, 'CONTINUOUS'],
  ['A-WALL', 7, 'CONTINUOUS'],
  ['A-DOOR', 4, 'CONTINUOUS'],
  ['A-GLAZ', 5, 'CONTINUOUS'],
  ['A-STAIR', 7, 'CONTINUOUS'],
  ['A-FURN', 8, 'CONTINUOUS'],
  ['A-ROOF', 6, 'CONTINUOUS'],
  ['A-ANNO-TEXT', 7, 'CONTINUOUS'],
  ['A-ANNO-DIMS', 1, 'CONTINUOUS'],
  ['A-ANNO-MARK', 2, 'CONTINUOUS'],
];

const FURN_LABEL: Partial<Record<Furniture['kind'], string>> = { fridge: 'REF', washing_machine: 'WM', tv_unit: 'TV', wardrobe: 'WARDROBE' };

class Writer {
  out: string[] = [];
  constructor(
    private s: number, // feet -> drawing units
    private D: number, // plot depth in feet, for the y flip
  ) {}
  X = (x: number) => x * this.s;
  Y = (y: number) => (this.D - y) * this.s;
  n = (v: number) => (Math.abs(v) < 1e-9 ? '0' : String(Math.round(v * 10000) / 10000));
  pair(code: number, value: string | number) {
    this.out.push(String(code), typeof value === 'number' ? this.n(value) : value);
  }
  line(layer: string, x1: number, y1: number, x2: number, y2: number, ltype?: string) {
    if (Math.hypot(x2 - x1, y2 - y1) < 1e-6) return;
    this.pair(0, 'LINE');
    this.pair(8, layer);
    if (ltype) this.pair(6, ltype);
    this.pair(10, this.X(x1));
    this.pair(20, this.Y(y1));
    this.pair(30, 0);
    this.pair(11, this.X(x2));
    this.pair(21, this.Y(y2));
    this.pair(31, 0);
  }
  poly(layer: string, pts: [number, number][], closed: boolean) {
    this.pair(0, 'POLYLINE');
    this.pair(8, layer);
    this.pair(66, 1);
    this.pair(10, 0);
    this.pair(20, 0);
    this.pair(30, 0);
    this.pair(70, closed ? 1 : 0);
    for (const [x, y] of pts) {
      this.pair(0, 'VERTEX');
      this.pair(8, layer);
      this.pair(10, this.X(x));
      this.pair(20, this.Y(y));
      this.pair(30, 0);
    }
    this.pair(0, 'SEQEND');
    this.pair(8, layer);
  }
  rect(layer: string, r: Rect) {
    this.poly(
      layer,
      [
        [r.x, r.y],
        [r.x + r.w, r.y],
        [r.x + r.w, r.y + r.h],
        [r.x, r.y + r.h],
      ],
      true,
    );
  }
  circle(layer: string, cx: number, cy: number, r: number) {
    this.pair(0, 'CIRCLE');
    this.pair(8, layer);
    this.pair(10, this.X(cx));
    this.pair(20, this.Y(cy));
    this.pair(30, 0);
    this.pair(40, r * this.s);
  }
  /** Quarter arc centred on (cx, cy) from point a to point b (plan coordinates), drawn the short way. */
  arc(layer: string, cx: number, cy: number, a: [number, number], b: [number, number]) {
    const ang = (p: [number, number]) => (Math.atan2(this.Y(p[1]) - this.Y(cy), this.X(p[0]) - this.X(cx)) * 180) / Math.PI;
    let s = ang(a);
    let e = ang(b);
    if ((((e - s) % 360) + 360) % 360 > 180) [s, e] = [e, s];
    this.pair(0, 'ARC');
    this.pair(8, layer);
    this.pair(10, this.X(cx));
    this.pair(20, this.Y(cy));
    this.pair(30, 0);
    this.pair(40, Math.hypot(a[0] - cx, a[1] - cy) * this.s);
    this.pair(50, (s + 360) % 360);
    this.pair(51, (e + 360) % 360);
  }
  /** Text centred on (x, y); height in feet; rotation in degrees (counter-clockwise, CAD convention). */
  text(layer: string, x: number, y: number, h: number, value: string, rotation = 0) {
    this.pair(0, 'TEXT');
    this.pair(8, layer);
    this.pair(10, this.X(x));
    this.pair(20, this.Y(y));
    this.pair(30, 0);
    this.pair(40, h * this.s);
    this.pair(1, value.replace(/[\r\n]+/g, ' '));
    if (rotation) this.pair(50, rotation);
    this.pair(72, 1);
    this.pair(73, 2);
    this.pair(11, this.X(x));
    this.pair(21, this.Y(y));
    this.pair(31, 0);
  }
}

function ftIn(ft: number): string {
  const t = Math.round(ft * 12);
  return `${Math.floor(t / 12)}'-${t % 12}"`;
}

function mm(ft: number): string {
  return `${Math.round(ft * 304.8)}`;
}

/** Cut and band of an opening in a wall: along-wall interval [a0, a1], across-wall band [b0, b1]. */
interface Gap {
  horiz: boolean;
  a0: number;
  a1: number;
  b0: number;
  b1: number;
}

function doorGap(d: Door): Gap {
  const t = d.external ? WALL.ext : WALL.int;
  const horiz = d.orientation === 'h';
  const c = horiz ? d.y : d.x;
  const mid = horiz ? d.x : d.y;
  const [b0, b1] = d.external ? (d.swing > 0 ? [c, c + t] : [c - t, c]) : [c - t / 2, c + t / 2];
  return { horiz, a0: mid - d.width / 2, a1: mid + d.width / 2, b0, b1 };
}

function windowGap(w: Window): Gap {
  const horiz = w.orientation === 'h';
  const c = horiz ? w.y : w.x;
  const a0 = (horiz ? w.x : w.y) - w.width / 2;
  const inward = -w.outward;
  return { horiz, a0, a1: a0 + w.width, b0: Math.min(c, c + inward * WALL.ext), b1: Math.max(c, c + inward * WALL.ext) };
}

/** A wall face from a0 to a1 at `at`, minus the openings that cut it. */
function faceSegments(horiz: boolean, at: number, a0: number, a1: number, gaps: Gap[]): [number, number][] {
  let segs: [number, number][] = [[Math.min(a0, a1), Math.max(a0, a1)]];
  for (const g of gaps) {
    if (g.horiz !== horiz || at < g.b0 - 0.02 || at > g.b1 + 0.02) continue;
    const next: [number, number][] = [];
    for (const [s, e] of segs) {
      if (g.a1 <= s || g.a0 >= e) next.push([s, e]);
      else {
        if (g.a0 > s) next.push([s, g.a0]);
        if (g.a1 < e) next.push([g.a1, e]);
      }
    }
    segs = next;
  }
  return segs.filter(([s, e]) => e - s > 0.01);
}

export function layoutToDxf(layout: Layout, floorIndex: number, units: DxfUnits = 'in', generatedAt = new Date(), roadLabel = 'ROAD'): string {
  const s = units === 'in' ? 12 : 304.8;
  const { W, D } = plotSize(layout.plot);
  const own = roadLabel === 'ROAD'; // a house with its own roof, not a flat
  const roof = own && isRoof(layout, floorIndex) ? roofOf(layout) : null;
  const f: FloorPlan = roof
    ? { level: roof.level, rooms: [], doors: roof.stair?.door ? [roof.stair.door] : [], windows: [], furniture: [], balconies: layout.floors[roof.level - 1].balconies }
    : (layout.floors[floorIndex] ?? layout.floors[0]);
  const ground = f.level === 0;
  const w = new Writer(s, D);
  const b = layout.building;
  const pad = 10;

  // ---- header and tables ----
  w.pair(0, 'SECTION');
  w.pair(2, 'HEADER');
  w.pair(9, '$ACADVER');
  w.pair(1, 'AC1009');
  w.pair(9, '$INSBASE');
  w.pair(10, 0);
  w.pair(20, 0);
  w.pair(30, 0);
  w.pair(9, '$EXTMIN');
  w.pair(10, w.X(-pad));
  w.pair(20, w.Y(D + pad));
  w.pair(30, 0);
  w.pair(9, '$EXTMAX');
  w.pair(10, w.X(W + pad));
  w.pair(20, w.Y(-pad));
  w.pair(30, 0);
  w.pair(9, '$LUNITS');
  w.pair(70, units === 'in' ? 4 : 2);
  w.pair(9, '$LUPREC');
  w.pair(70, units === 'in' ? 3 : 0);
  w.pair(9, '$LTSCALE');
  w.pair(40, s);
  w.pair(0, 'ENDSEC');

  w.pair(0, 'SECTION');
  w.pair(2, 'TABLES');
  w.pair(0, 'TABLE');
  w.pair(2, 'LTYPE');
  w.pair(70, 3);
  const ltypes: [string, string, number[]][] = [
    ['CONTINUOUS', 'Solid line', []],
    ['DASHED', 'Dashed __ __ __', [0.5, -0.25]],
    ['DASHDOT', 'Dash dot __ . __ .', [1, -0.25, 0, -0.25]],
  ];
  for (const [name, desc, dashes] of ltypes) {
    w.pair(0, 'LTYPE');
    w.pair(2, name);
    w.pair(70, 0);
    w.pair(3, desc);
    w.pair(72, 65);
    w.pair(73, dashes.length);
    w.pair(40, dashes.reduce((a, d) => a + Math.abs(d), 0));
    for (const d of dashes) w.pair(49, d);
  }
  w.pair(0, 'ENDTAB');
  w.pair(0, 'TABLE');
  w.pair(2, 'LAYER');
  w.pair(70, LAYERS.length + 1);
  for (const [name, color, lt] of [['0', 7, 'CONTINUOUS'] as [string, number, string], ...LAYERS]) {
    w.pair(0, 'LAYER');
    w.pair(2, name);
    w.pair(70, 0);
    w.pair(62, color);
    w.pair(6, lt);
  }
  w.pair(0, 'ENDTAB');
  w.pair(0, 'TABLE');
  w.pair(2, 'STYLE');
  w.pair(70, 1);
  w.pair(0, 'STYLE');
  w.pair(2, 'STANDARD');
  w.pair(70, 0);
  w.pair(40, 0);
  w.pair(41, 1);
  w.pair(50, 0);
  w.pair(71, 0);
  w.pair(42, 0.2 * s);
  w.pair(3, 'txt');
  w.pair(4, '');
  w.pair(0, 'ENDTAB');
  w.pair(0, 'ENDSEC');

  // ---- entities ----
  w.pair(0, 'SECTION');
  w.pair(2, 'ENTITIES');

  // Site: plot boundary, road, lawn, parking, cars and trees.
  w.rect('A-PLOT', { x: 0, y: 0, w: W, h: D });
  const rs = layout.plot.roadSide;
  const roadEdge: [number, number, number, number] = rs === 'N' ? [-pad, -1, W + pad, -1] : rs === 'S' ? [-pad, D + 1, W + pad, D + 1] : rs === 'W' ? [-1, -pad, -1, D + pad] : [W + 1, -pad, W + 1, D + pad];
  w.line('A-ROAD', ...roadEdge);
  const off = 5;
  const [rx1, ry1, rx2, ry2] = roadEdge;
  const ox = rs === 'W' ? -off : rs === 'E' ? off : 0;
  const oy = rs === 'N' ? -off : rs === 'S' ? off : 0;
  w.line('A-ROAD', rx1 + ox, ry1 + oy, rx2 + ox, ry2 + oy, 'DASHED');
  w.text('A-ROAD', (rx1 + rx2) / 2 + ox / 2, (ry1 + ry2) / 2 + oy / 2, 0.9, roadLabel, rs === 'E' || rs === 'W' ? 90 : 0);
  if (ground) {
    for (const o of layout.open) {
      w.rect('A-SITE', o);
      w.text('A-SITE', o.x + o.w / 2, o.y + 1.2, 0.7, o.kind === 'lawn' ? `LAWN ${Math.round(o.area)} SQ FT` : 'PARKING');
    }
    for (const it of layout.site) drawFurniture(w, it, 'A-SITE');
  }

  // Walls: building outline and every room's clear floor, cut at openings.
  const gaps = [...f.doors.map(doorGap), ...f.windows.map(windowGap)];
  const faces: Rect[] = roof ? (roof.stair ? [roof.stair.outer, roof.stair.inside] : []) : [b, ...f.rooms.map((r) => interior(r, b))];
  for (const r of faces) {
    for (const [y, x0, x1] of [
      [r.y, r.x, r.x + r.w],
      [r.y + r.h, r.x, r.x + r.w],
    ])
      for (const [a, c] of faceSegments(true, y, x0, x1, gaps)) w.line('A-WALL', a, y, c, y);
    for (const [x, y0, y1] of [
      [r.x, r.y, r.y + r.h],
      [r.x + r.w, r.y, r.y + r.h],
    ])
      for (const [a, c] of faceSegments(false, x, y0, y1, gaps)) w.line('A-WALL', x, a, x, c);
  }

  // Roof: both faces of the parapet, up to the stair room, and the tank above it.
  if (roof) {
    const o = roof.stair?.outer;
    for (const r of [b, roof.inner]) {
      const cut = (horiz: boolean): Gap[] => (o ? [horiz ? { horiz, a0: o.x, a1: o.x + o.w, b0: o.y, b1: o.y + o.h } : { horiz, a0: o.y, a1: o.y + o.h, b0: o.x, b1: o.x + o.w }] : []);
      for (const y of [r.y, r.y + r.h]) for (const [a, c] of faceSegments(true, y, r.x, r.x + r.w, cut(true))) w.line('A-ROOF', a, y, c, y);
      for (const x of [r.x, r.x + r.w]) for (const [a, c] of faceSegments(false, x, r.y, r.y + r.h, cut(false))) w.line('A-ROOF', x, a, x, c);
    }
    const size = (r: Rect) => (units === 'in' ? `${ftIn(r.w)} x ${ftIn(r.h)}` : `${mm(r.w)} x ${mm(r.h)}`);
    const { x, y, w: fw, h: fh } = roof.free;
    const h = Math.min(0.75, fw / 14);
    w.text('A-ANNO-TEXT', x + fw / 2, y + fh / 2 - h * 1.6, h, 'OPEN TERRACE');
    w.text('A-ANNO-TEXT', x + fw / 2, y + fh / 2, h * 0.75, `${Math.round(roof.area)} SQ FT`);
    w.text('A-ANNO-TEXT', x + fw / 2, y + fh / 2 + h * 1.4, h * 0.75, `PARAPET ${units === 'in' ? ftIn(PARAPET) : `${mm(PARAPET)} mm`} HIGH`);
    if (roof.stair) {
      const { tank, inside } = roof.stair;
      const [x0, y0, x1, y1] = [tank.x, tank.y, tank.x + tank.w, tank.y + tank.h];
      for (const s4 of [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]] as const) w.line('A-ROOF', ...s4, 'DASHED');
      const [cx, cy] = [x0 + tank.w / 2, y0 + tank.h / 2];
      w.text('A-ANNO-TEXT', cx, cy - 0.8, 0.45, 'WATER TANK');
      w.text('A-ANNO-TEXT', cx, cy, 0.45, 'ABOVE');
      w.text('A-ANNO-TEXT', cx, cy + 0.8, 0.4, size(tank));
      // The room's name, in the longer free end beside the tank.
      const lying = inside.w > inside.h;
      const [nx, ny] = lying ? [(x1 + inside.x + inside.w) / 2, cy] : [cx, (y1 + inside.y + inside.h) / 2];
      w.text('A-ANNO-TEXT', nx, ny - 0.4, 0.45, 'STAIR ROOM');
      w.text('A-ANNO-TEXT', nx, ny + 0.45, 0.4, size(inside));
      drawStair(w, inside, false, true);
    }
  }

  // Balconies: slab edge and railing, open towards the building.
  for (const x of f.balconies ?? []) {
    for (const k of [0, 0.3]) {
      // Set in by k on the open sides only; the side on the wall has no line.
      const x0 = x.x + (x.side === 'E' ? 0 : k);
      const x1 = x.x + x.w - (x.side === 'W' ? 0 : k);
      const y0 = x.y + (x.side === 'S' ? 0 : k);
      const y1 = x.y + x.h - (x.side === 'N' ? 0 : k);
      if (x.side !== 'S') w.line('A-WALL', x0, y0, x1, y0);
      if (x.side !== 'N') w.line('A-WALL', x0, y1, x1, y1);
      if (x.side !== 'E') w.line('A-WALL', x0, y0, x0, y1);
      if (x.side !== 'W') w.line('A-WALL', x1, y0, x1, y1);
    }
    // The name and size run along the balcony, small enough to stay inside its railing.
    const lying = x.side === 'N' || x.side === 'S';
    const [long, short] = lying ? [x.w, x.h] : [x.h, x.w];
    const size = units === 'in' ? `${ftIn(long)} x ${ftIn(short)}` : `${mm(long)} x ${mm(short)}`;
    for (const [off, h, t] of [[-0.45, 0.55, roof ? 'BALCONY BELOW' : 'BALCONY'], [0.55, 0.45, size]] as const) {
      w.text('A-ANNO-TEXT', x.x + x.w / 2 + (lying ? 0 : off), x.y + x.h / 2 + (lying ? off : 0), Math.min(h, (long - 1) / t.length), t, lying ? 0 : 90);
    }
  }

  // Doors: jambs, leaves and swing arcs (archways as a dashed line).
  for (const d of f.doors) {
    const g = doorGap(d);
    const P = (along: number, across: number): [number, number] => (g.horiz ? [along, across] : [across, along]);
    for (const a of [g.a0, g.a1]) w.line('A-WALL', ...P(a, g.b0), ...P(a, g.b1));
    const c = g.horiz ? d.y : d.x;
    if (d.kind === 'sliding') {
      const third = (g.b1 - g.b0) / 3;
      const half = d.width / 2;
      w.line('A-DOOR', ...P(g.a0, g.b0 + third), ...P(g.a0 + half + 0.2, g.b0 + third));
      w.line('A-DOOR', ...P(g.a1 - half - 0.2, g.b0 + 2 * third), ...P(g.a1, g.b0 + 2 * third));
      continue;
    }
    if (d.kind === 'opening') {
      w.line('A-DOOR', ...P(g.a0, c), ...P(g.a1, c), 'DASHED');
      continue;
    }
    const face = d.swing > 0 ? g.b1 : g.b0;
    const half = d.width / 2;
    const leaves: [number, number][] = d.kind === 'double' ? [[g.a0, half], [g.a1, -half]] : d.hinge === 'start' ? [[g.a0, d.width]] : [[g.a1, -d.width]];
    for (const [hingeAt, len] of leaves) {
      const r = Math.abs(len);
      const hinge = P(hingeAt, face);
      const open = P(hingeAt, face + d.swing * r);
      const closed = P(hingeAt + len, face);
      w.line('A-DOOR', ...hinge, ...open);
      w.arc('A-DOOR', hinge[0], hinge[1], closed, open);
    }
  }

  // Windows: jambs and glazing lines.
  for (const win of f.windows) {
    const g = windowGap(win);
    const P = (along: number, across: number): [number, number] => (g.horiz ? [along, across] : [across, along]);
    for (const a of [g.a0, g.a1]) w.line('A-WALL', ...P(a, g.b0), ...P(a, g.b1));
    const mid = (g.b0 + g.b1) / 2;
    const glass = win.kind === 'window' ? [g.b0, mid - 0.06, mid + 0.06, g.b1] : [g.b0, mid, g.b1];
    for (const l of glass) w.line('A-GLAZ', ...P(g.a0, l), ...P(g.a1, l));
  }

  // Stairs.
  for (const r of f.rooms.filter((x) => x.type === 'staircase')) drawStair(w, interior(r, b), own || !r.id.includes('@'), r.id.includes('@'));

  // Furniture and fixtures.
  for (const it of f.furniture) drawFurniture(w, it, 'A-FURN');

  // Room names and clear sizes.
  for (const r of f.rooms) {
    const i = interior(r, b);
    const short = Math.min(i.w, i.h);
    const hName = Math.max(0.45, Math.min(0.75, short / 9));
    const cx = i.x + i.w / 2;
    const cy = i.y + i.h / 2;
    const name = r.label.replace(/^Bath \((.*)\)$/, 'Bath').toUpperCase();
    w.text('A-ANNO-TEXT', cx, cy - hName * 0.7, hName, name);
    if (short > 4) w.text('A-ANNO-TEXT', cx, cy + hName * 0.75, hName * 0.75, units === 'in' ? `${ftIn(i.w)} x ${ftIn(i.h)}` : `${mm(i.w)} x ${mm(i.h)}`);
  }

  // Marks from the door and window list.
  if (own) {
    const m = openingsOf(layout).marks[Math.min(floorIndex, layout.floors.length)];
    const all = [...f.doors.map((d, i) => [d, m.doors[i]] as const), ...f.windows.map((d, i) => [d, m.windows[i]] as const)];
    for (const [d, mark] of all) {
      const [x, y] = markSpot(d);
      const half = 0.25 + mark.length * 0.24;
      w.rect('A-ANNO-MARK', { x: x - half, y: y - 0.45, w: half * 2, h: 0.9 });
      w.text('A-ANNO-MARK', x, y, 0.45, mark);
    }
  }

  // Dimension strings: building and plot, on the sides away from the road.
  const label = (ft: number) => (units === 'in' ? ftIn(ft) : `${mm(ft)} mm`);
  const top = rs !== 'N';
  const left = rs !== 'W';
  // Past the balconies on that side.
  const out = Math.max(0, ...(f.balconies ?? []).map((x) => (top ? -x.y : x.y + x.h - D)));
  dimension(w, b.x, top ? b.y : b.y + b.h, b.x + b.w, top ? b.y : b.y + b.h, top ? -(b.y + 2.5 + out) : D - b.y - b.h + 2.5 + out, label(b.w));
  dimension(w, left ? b.x : b.x + b.w, b.y, left ? b.x : b.x + b.w, b.y + b.h, left ? -(b.x + 2.5) : W - b.x - b.w + 2.5, label(b.h));
  dimension(w, 0, top ? 0 : D, W, top ? 0 : D, top ? -5 - out : 5 + out, `PLOT ${label(W)}`);
  dimension(w, left ? 0 : W, 0, left ? 0 : W, D, left ? -5 : 5, `PLOT ${label(D)}`);

  // North arrow and title block.
  const nx = left ? W + 5 : -5;
  const ny = top ? D + 4 : -6;
  w.circle('A-ANNO-TEXT', nx, ny, 1.6);
  w.poly('A-ANNO-TEXT', [
    [nx, ny - 1.35],
    [nx + 0.6, ny + 0.6],
    [nx, ny + 0.15],
    [nx - 0.6, ny + 0.6],
  ], true);
  w.text('A-ANNO-TEXT', nx, ny - 2.2, 0.8, 'N');
  const floorName = roof ? 'ROOF PLAN' : f.level === 0 ? 'GROUND FLOOR PLAN' : `FLOOR ${f.level} PLAN`;
  const ty = D + (top ? 7.5 : 3);
  const tx = W / 2;
  w.text('A-ANNO-TEXT', tx, ty, 0.9, `INDUS - ${layout.name.toUpperCase()} - ${floorName}`);
  w.text(
    'A-ANNO-TEXT',
    tx,
    ty + 1.4,
    0.5,
    `PLOT ${label(layout.plot.width)} FRONTAGE x ${label(layout.plot.depth)} DEPTH, ROAD ${({ N: 'NORTH', S: 'SOUTH', E: 'EAST', W: 'WEST' } as const)[rs]} - BUILT ${Math.round(layout.builtArea)} SQ FT`,
  );
  w.text(
    'A-ANNO-TEXT',
    tx,
    ty + 2.3,
    0.4,
    `UNITS: ${units === 'in' ? 'INCHES (ARCHITECTURAL)' : 'MILLIMETRES'} - EXT WALL ${label(WALL.ext)}, INT WALL ${label(WALL.int)} - GENERATED ${generatedAt.toISOString().slice(0, 10)} - CHECK WITH A LICENSED ARCHITECT BEFORE CONSTRUCTION`,
  );

  w.pair(0, 'ENDSEC');
  w.pair(0, 'EOF');
  return w.out.join('\r\n') + '\r\n';
}

/** Dimension line with extension lines, architectural ticks and the measurement above the line. */
function dimension(w: Writer, x1: number, y1: number, x2: number, y2: number, offset: number, text: string) {
  const horiz = Math.abs(y1 - y2) < 1e-6;
  const [dx, dy] = horiz ? [0, offset] : [offset, 0];
  const a: [number, number] = [x1 + dx, y1 + dy];
  const c: [number, number] = [x2 + dx, y2 + dy];
  const sgn = Math.sign(offset) || 1;
  w.line('A-ANNO-DIMS', x1 + (horiz ? 0 : sgn * 0.4), y1 + (horiz ? sgn * 0.4 : 0), a[0] + (horiz ? 0 : sgn * 0.5), a[1] + (horiz ? sgn * 0.5 : 0));
  w.line('A-ANNO-DIMS', x2 + (horiz ? 0 : sgn * 0.4), y2 + (horiz ? sgn * 0.4 : 0), c[0] + (horiz ? 0 : sgn * 0.5), c[1] + (horiz ? sgn * 0.5 : 0));
  w.line('A-ANNO-DIMS', a[0], a[1], c[0], c[1]);
  for (const p of [a, c]) w.line('A-ANNO-DIMS', p[0] - 0.35, p[1] + 0.35, p[0] + 0.35, p[1] - 0.35);
  if (horiz) w.text('A-ANNO-DIMS', (a[0] + c[0]) / 2, a[1] - 0.55, 0.55, text);
  else w.text('A-ANNO-DIMS', a[0] - 0.55, (a[1] + c[1]) / 2, 0.55, text, 90);
}

function drawStair(w: Writer, r: Rect, up: boolean, down: boolean) {
  const horiz = r.w >= r.h;
  const L = horiz ? r.w : r.h;
  const S = horiz ? r.h : r.w;
  const landing = Math.min(S / 2 + 0.2, L * 0.35);
  const flight = L - landing;
  const n = Math.max(3, Math.floor(flight / 0.85));
  const P = (along: number, across: number): [number, number] => (horiz ? [r.x + along, r.y + across] : [r.x + across, r.y + along]);
  for (let i = 1; i <= n; i++) w.line('A-STAIR', ...P((flight / n) * i, 0), ...P((flight / n) * i, S));
  w.line('A-STAIR', ...P(0, S / 2), ...P(flight, S / 2));
  const q = S / 4;
  const [from, to] = up ? [q, S - q] : [S - q, q]; // where the stair ends, the arrow goes down from the last step
  const walk = [P(0.4, from), P(flight + landing / 2, from), P(flight + landing / 2, to), P(0.9, to)];
  w.poly('A-STAIR', walk, false);
  const [ax, ay] = walk[3];
  const [bx, by] = P(1.5, to);
  const ang = Math.atan2(ay - by, ax - bx);
  for (const da of [-0.45, 0.45]) w.line('A-STAIR', ax, ay, ax - 0.45 * Math.cos(ang + da), ay - 0.45 * Math.sin(ang + da));
  if (up) w.line('A-STAIR', ...P(flight * 0.55, 0), ...P(flight * 0.4, S / 2));
  if (up) w.text('A-STAIR', ...P(0.9, q - 0.5), 0.45, 'UP');
  if (down) w.text('A-STAIR', ...P(0.9, S - q + 0.5), 0.45, 'DN');
}

/** Furniture outlines with the details that make them readable in CAD. */
function drawFurniture(w: Writer, it: Furniture, layer: string) {
  const { x, y, w: fw, h: fh } = it;
  const cx = x + fw / 2;
  const cy = y + fh / 2;
  // Back of the item: rot 0 = against the north wall (small y), then clockwise.
  const back = (depth: number): Rect =>
    it.rot === 0 ? { x, y, w: fw, h: depth } : it.rot === 180 ? { x, y: y + fh - depth, w: fw, h: depth } : it.rot === 90 ? { x: x + fw - depth, y, w: depth, h: fh } : { x, y, w: depth, h: fh };
  switch (it.kind) {
    case 'tree':
      w.circle(layer, cx, cy, fw / 2);
      w.circle(layer, cx, cy, fw / 6);
      return;
    case 'shrub':
      w.circle(layer, cx, cy, fw / 2);
      return;
    case 'planter':
      w.circle(layer, cx, cy, fw / 2);
      w.circle(layer, cx, cy, fw * 0.36);
      return;
    case 'wc':
      w.rect(layer, back(0.6));
      w.circle(layer, cx, cy + (it.rot === 0 ? 0.25 : it.rot === 180 ? -0.25 : 0), Math.min(fw, fh) * 0.36);
      return;
    case 'basin':
    case 'sink_kitchen':
    case 'utility_sink':
      w.rect(layer, it);
      w.circle(layer, cx, cy, Math.min(fw, fh) * 0.3);
      return;
    case 'hob':
      w.rect(layer, it);
      for (const [dx, dy] of [
        [-0.25, -0.25],
        [0.25, -0.25],
        [-0.25, 0.25],
        [0.25, 0.25],
      ])
        w.circle(layer, cx + dx * fw, cy + dy * fh, Math.min(fw, fh) * 0.15);
      return;
    case 'bed_king':
    case 'bed_queen':
    case 'bed_single': {
      w.rect(layer, it);
      const head = back(0.35);
      w.rect(layer, head);
      // Pillows just below the headboard.
      const horizHead = it.rot === 0 || it.rot === 180;
      const pillows = it.kind === 'bed_single' ? 1 : 2;
      const span = horizHead ? fw : fh;
      const pw = span / pillows - 0.4;
      for (let i = 0; i < pillows; i++) {
        const a = 0.2 + i * (span / pillows);
        const depth0 = 0.5;
        const pr: Rect =
          it.rot === 0
            ? { x: x + a, y: y + depth0, w: pw, h: 1.1 }
            : it.rot === 180
              ? { x: x + a, y: y + fh - depth0 - 1.1, w: pw, h: 1.1 }
              : it.rot === 90
                ? { x: x + fw - depth0 - 1.1, y: y + a, w: 1.1, h: pw }
                : { x: x + depth0, y: y + a, w: 1.1, h: pw };
        w.rect(layer, pr);
      }
      return;
    }
    case 'sofa3':
    case 'sofa2':
    case 'armchair':
      w.rect(layer, it);
      w.rect(layer, back(0.7));
      return;
    case 'shower':
      w.rect(layer, it);
      w.line(layer, x, y, x + fw, y + fh);
      w.line(layer, x + fw, y, x, y + fh);
      return;
    case 'decor': {
      const shape = CATALOG_BY_ID.get(it.item ?? '')?.shape;
      const round = shape && ['pot', 'plant', 'vase', 'bowl', 'rug_round', 'lamp', 'round_table', 'stool', 'beanbag', 'basket', 'birdbath', 'umbrella', 'bin'].includes(shape);
      if (round) w.circle(layer, cx, cy, Math.min(fw, fh) / 2);
      else w.rect(layer, it);
      return;
    }
    case 'car':
      w.rect(layer, it);
      w.rect(layer, { x: x + fw * 0.15, y: y + fh * 0.2, w: fw * 0.7, h: fh * 0.6 });
      return;
    default:
      w.rect(layer, it);
      if (FURN_LABEL[it.kind] && Math.min(fw, fh) > 1) w.text(layer, cx, cy, Math.min(0.4, Math.min(fw, fh) * 0.4), FURN_LABEL[it.kind]!, fw < fh ? 90 : 0);
  }
}
