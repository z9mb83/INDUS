import { WALL, type Door, type Layout, type Rect } from '../schema';
import { interior } from './furniture';

/**
 * The flat roof of a house, worked out once for the plan, the CAD file and the 3D view: a terrace
 * with a parapet and, over the stair, a stair room with a door and the water tank. Feet, like the plans.
 */
export const PARAPET = 3; // height
export const STAIR_ROOM = 8; // height
const DOOR = 2.5;

/** Whether a floor is an open terrace round the stair (the planner had no rooms left to put there). */
export const isTerrace = (l: Layout, floorIdx: number) => !!l.floors[floorIdx]?.rooms.some((r) => r.id.startsWith('terrace-'));
/** How many storeys of the house have rooms: the terrace is on top of them. */
export const roofLevel = (l: Layout) => {
  const k = l.floors.findIndex((_, i) => isTerrace(l, i));
  return k > 0 ? k : l.floors.length;
};
/** Whether drawing number `floorIdx` is the roof: a floor planned as a terrace, or one past the last floor. */
export const isRoof = (l: Layout, floorIdx: number) => floorIdx >= l.floors.length || isTerrace(l, floorIdx);

export interface Roof {
  level: number;
  /** The terrace inside the parapet, the stair room's part of it included. */
  inner: Rect;
  /** Open terrace, sq ft. */
  area: number;
  /** The stair room: outer face of its walls, the room inside, and the tank on top. A single-storey house has none. */
  stair?: { id: string; outer: Rect; inside: Rect; tank: Rect; door?: Door };
  /** The largest free part of the terrace: the place for its name. */
  free: Rect;
}

export function roofOf(l: Layout): Roof {
  const B = l.building;
  const t = WALL.ext;
  const level = roofLevel(l);
  const inner = { x: B.x + t, y: B.y + t, w: B.w - 2 * t, h: B.h - 2 * t };
  const room = l.floors[level - 1]?.rooms.find((r) => r.type === 'staircase');
  if (!room) return { level, inner, area: inner.w * inner.h, free: inner };

  const i = interior(room, B);
  const outer = { x: i.x - t, y: i.y - t, w: i.w + 2 * t, h: i.h + 2 * t };
  const [x1, y1, X1, Y1] = [outer.x + outer.w, outer.y + outer.h, inner.x + inner.w, inner.y + inner.h];
  const gap = { N: outer.y - inner.y, S: Y1 - y1, W: outer.x - inner.x, E: X1 - x1 };
  type Side = keyof typeof gap;

  // The upper flight arrives at the start of the long axis, on the far half (see StairSymbol): the door
  // is there, in the end wall or else in the wall beside the last steps.
  const lying = i.w >= i.h;
  const sides: Side[] = lying ? ['W', 'S', 'N', 'E'] : ['N', 'E', 'W', 'S'];
  const side = sides.find((s) => gap[s] >= DOOR + 0.5) ?? [...sides].sort((a, b) => gap[b] - gap[a])[0];
  const ends = side === sides[0] || side === sides[3];
  const across = Math.min(i.w, i.h);
  const along = ends ? Math.min(across * 0.75, across - DOOR / 2 - 0.1) : DOOR / 2 + 0.1;
  // The opening is measured from the wall's inner face, so that the leaf swings out onto the terrace.
  const wall = { N: i.y, S: i.y + i.h, W: i.x, E: i.x + i.w }[side];
  const flat = side === 'N' || side === 'S';
  const door: Door | undefined =
    gap[side] < DOOR
      ? undefined
      : {
          ...(flat ? { x: i.x + along, y: wall } : { x: wall, y: i.y + along }),
          orientation: flat ? 'h' : 'v',
          width: DOOR,
          kind: 'single',
          swing: side === 'S' || side === 'E' ? 1 : -1,
          hinge: 'start',
          external: true,
        };

  const size = Math.min(5, across - 1);
  const tank = { x: i.x + (i.w - size) / 2, y: i.y + (i.h - size) / 2, w: size, h: size };
  const strips: Rect[] = [
    { x: inner.x, y: inner.y, w: inner.w, h: gap.N },
    { x: inner.x, y: y1, w: inner.w, h: gap.S },
    { x: inner.x, y: inner.y, w: gap.W, h: inner.h },
    { x: x1, y: inner.y, w: gap.E, h: inner.h },
  ];
  const free = strips.sort((a, b) => b.w * b.h - a.w * a.h)[0];
  const covered = (Math.min(x1, X1) - Math.max(outer.x, inner.x)) * (Math.min(y1, Y1) - Math.max(outer.y, inner.y));
  return { level, inner, area: inner.w * inner.h - covered, stair: { id: room.id, outer, inside: i, tank, door }, free };
}
