import type { Furniture, FurnitureKind, Layout, Rect, RoomType } from '../schema';
import { CATALOG, CATALOG_BY_ID } from '../catalog/items';

/**
 * Order in which the studio's agent cursors build a finished plan on the canvas.
 * The solver places everything at once; this only decides which agent carries which room, door, window
 * or piece of furniture and in what order, so every piece lands exactly where the solver put it.
 */

export type Crew = 'bedrooms' | 'living' | 'service' | 'site';

export const CREWS: Record<Crew, { name: string; color: string }> = {
  bedrooms: { name: 'Bedroom agent', color: '#2f5d8a' },
  living: { name: 'Living agent', color: '#7c4dbd' },
  service: { name: 'Kitchen & bath agent', color: '#c2552d' },
  site: { name: 'Site agent', color: '#3f7d4e' },
};

export const KIND_LABEL: Record<FurnitureKind, string> = {
  bed_king: 'King bed',
  bed_queen: 'Queen bed',
  bed_single: 'Single bed',
  nightstand: 'Nightstand',
  wardrobe: 'Wardrobe',
  sofa3: 'Sofa',
  sofa2: 'Loveseat',
  armchair: 'Armchair',
  coffee_table: 'Coffee table',
  tv_unit: 'TV unit',
  dining_table: 'Dining table',
  counter: 'Counter',
  sink_kitchen: 'Kitchen sink',
  hob: 'Hob',
  fridge: 'Fridge',
  wc: 'WC',
  basin: 'Basin',
  shower: 'Shower',
  desk: 'Desk',
  chair: 'Chair',
  bookshelf: 'Bookshelf',
  pooja_unit: 'Pooja unit',
  shelves: 'Shelves',
  washing_machine: 'Washer',
  utility_sink: 'Utility sink',
  car: 'Car',
  shrub: 'Shrub',
  tree: 'Tree',
  planter: 'Flower pot',
  decor: 'Decor',
};

/** Toolbar order: bedroom, living, kitchen, bath, other, outdoor. */
const PALETTE_ORDER: Tool[] = [
  'bed_king',
  'bed_queen',
  'bed_single',
  'nightstand',
  'wardrobe',
  'sofa3',
  'sofa2',
  'armchair',
  'coffee_table',
  'tv_unit',
  'dining_table',
  'counter',
  'sink_kitchen',
  'hob',
  'fridge',
  'wc',
  'basin',
  'shower',
  'desk',
  'chair',
  'bookshelf',
  'pooja_unit',
  'shelves',
  'washing_machine',
  'utility_sink',
  'car',
  'tree',
  'shrub',
  'planter',
];

const CREW_OF_ROOM: Record<RoomType, Crew> = {
  master_bedroom: 'bedrooms',
  bedroom: 'bedrooms',
  living: 'living',
  dining: 'living',
  study: 'living',
  pooja: 'living',
  hallway: 'living',
  staircase: 'living',
  store: 'service',
  kitchen: 'service',
  bathroom: 'service',
  toilet: 'service',
  utility: 'service',
};

/** What an agent picks from the toolbar: a structural tool, a core furniture kind, or `item:<catalog id>`. */
export type Tool = 'room' | 'door' | 'window' | 'ventilator' | 'lawn' | 'parking' | Exclude<FurnitureKind, 'decor'> | `item:${string}`;

const STRUCT_LABEL: Record<string, string> = { room: 'Room', door: 'Door', window: 'Window', ventilator: 'Ventilator', lawn: 'Lawn', parking: 'Parking' };

export function toolLabel(t: Tool): string {
  if (t.startsWith('item:')) return CATALOG_BY_ID.get(t.slice(5))?.name ?? 'Decor';
  return STRUCT_LABEL[t] ?? KIND_LABEL[t as FurnitureKind];
}

/** Toolbar group a tool belongs to. */
export function toolGroup(t: Tool): string {
  if (t in STRUCT_LABEL) return 'Structure';
  if (t.startsWith('item:')) return CATALOG_BY_ID.get(t.slice(5))?.category ?? 'Decor';
  if (t === 'car' || t === 'tree' || t === 'shrub' || t === 'planter') return 'Outdoor';
  return 'Furniture';
}

const itemName = (it: Furniture) => (it.kind === 'decor' ? (CATALOG_BY_ID.get(it.item ?? '')?.name ?? 'Decor') : KIND_LABEL[it.kind]);
const toolOf = (it: Furniture): Tool => (it.kind === 'decor' ? `item:${it.item}` : (it.kind as Tool));

const STRUCTURE: Tool[] = ['room', 'door', 'window', 'ventilator', 'lawn', 'parking'];

export interface Placement {
  /** Matches PlanView's `placed` keys: `r:<roomId>`, `o0` open space, `d0` door, `w0` window, `f0` furniture, `s0` site item. */
  key: string;
  tool: Tool;
  crew: Crew;
  /** draw: the agent drags out a rectangle (rooms, lawn, parking); drop: it carries the piece to `at`. */
  action: 'draw' | 'drop';
  rect: Rect;
  at: { x: number; y: number };
  /** Set for furniture, to draw the piece while it is carried. */
  item?: Furniture;
  label: string;
}

export interface BuildSequence {
  /** Pieces per crew, in the order that crew places them: rooms, then doors and windows, then furniture. */
  queues: Partial<Record<Crew, Placement[]>>;
  /** Tools used on this floor, in toolbar order. */
  palette: Tool[];
  total: number;
}

const centre = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const inRect = (p: { x: number; y: number }, r: Rect, pad = 0.6) => p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad;

export function buildSequence(layout: Layout, floor: number): BuildSequence {
  const f = layout.floors[floor] ?? layout.floors[0];
  const ground = f.level === 0;
  const rooms = new Map(f.rooms.map((r) => [r.id, r]));
  const crewOf = (roomId?: string): Crew => {
    const r = roomId ? rooms.get(roomId) : undefined;
    return r ? CREW_OF_ROOM[r.type] : 'living';
  };
  const order = (r: Rect) => r.y * 1000 + r.x;

  // Rooms in plan order (top-left first), then their openings, then furniture room by room, big pieces first.
  const roomSteps: Placement[] = [...f.rooms]
    .sort((a, b) => order(a) - order(b))
    .map((r) => ({ key: `r:${r.id}`, tool: 'room', crew: CREW_OF_ROOM[r.type], action: 'draw', rect: r, at: centre(r), label: r.label }));
  const openSteps: Placement[] = ground
    ? layout.open.map((o, i) => ({ key: `o${i}`, tool: o.kind, crew: 'site', action: 'draw', rect: o, at: centre(o), label: o.kind === 'lawn' ? 'Lawn' : 'Parking' }))
    : [];
  const doorSteps: Placement[] = f.doors.map((d, i) => {
    const room = d.into ?? f.rooms.find((r) => inRect(d, r))?.id;
    return { key: `d${i}`, tool: 'door', crew: d.main ? 'living' : crewOf(room), action: 'drop', rect: { x: d.x, y: d.y, w: 0, h: 0 }, at: { x: d.x, y: d.y }, label: d.main ? 'Main door' : `Door · ${rooms.get(room ?? '')?.label ?? 'passage'}` };
  });
  const windowSteps: Placement[] = f.windows.map((w, i) => ({
    key: `w${i}`,
    tool: w.kind,
    crew: crewOf(w.roomId),
    action: 'drop',
    rect: { x: w.x, y: w.y, w: 0, h: 0 },
    at: { x: w.x, y: w.y },
    label: `${w.kind === 'window' ? 'Window' : 'Ventilator'} · ${rooms.get(w.roomId)?.label ?? ''}`,
  }));
  const rankItem = (it: Furniture) => (it.roomId && rooms.get(it.roomId) ? order(rooms.get(it.roomId)!) : order(it));
  const furnitureSteps: Placement[] = [
    ...f.furniture.map((item, i) => ({ key: `f${i}`, item, crew: crewOf(item.roomId), label: `${itemName(item)}${item.roomId && rooms.get(item.roomId) ? ` · ${rooms.get(item.roomId)!.label}` : ''}` })),
    ...(ground ? layout.site.map((item, i) => ({ key: `s${i}`, item, crew: 'site' as Crew, label: itemName(item) })) : []),
  ]
    .sort((a, b) => rankItem(a.item) - rankItem(b.item) || b.item.w * b.item.h - a.item.w * a.item.h)
    .map((p) => ({ ...p, tool: toolOf(p.item), action: 'drop' as const, rect: p.item, at: centre(p.item) }));

  const queues: BuildSequence['queues'] = {};
  const all = [...roomSteps, ...openSteps, ...doorSteps, ...windowSteps, ...furnitureSteps];
  for (const p of all) (queues[p.crew] ??= []).push(p);
  const used = new Set(all.map((p) => p.tool));
  return { queues, palette: [...STRUCTURE, ...PALETTE_ORDER, ...CATALOG.map((c) => `item:${c.id}` as Tool)].filter((k) => used.has(k)), total: all.length };
}
