import { VENUES, type VenueBrief } from './types';

/**
 * Stairs that count as fire exits, from the National Building Code of India (SP 7:2016, Part 4):
 * - "all assembly buildings" (50 or more people gathering) have at least two staircases (1.2, 4.4.2.4.3.1);
 * - each at least 1.5 m wide where fewer than 150 people gather, else 2 m (4.4.2.4.3.2);
 * - exits as far apart as they can be (4.4.2.2). The 2026 edition gives half the floor's diagonal
 *   without sprinklers, used here.
 * The 2026 edition is looser about small buildings but is guidance; states adopt their own rules, so
 * this is a planning check and never an approval.
 */
export const ASSEMBLY = 50;
/** From this many people each stair is 2 m wide, not 1.5 m. */
export const CROWD = 150;
export const stairWidth = (people: number) => (people >= CROWD ? 6.6 : 5);
const WALL = 0.5;
const RISER = 0.492; // 150 mm
const TREAD = 0.984; // 300 mm
/** The clear floor in front of the fire stair's door upstairs. */
export const LOBBY = { w: 4, d: 5 } as const;

/** Is a second, enclosed stair planned? Only a first floor where guests sit gets one. */
export const hasFireStair = (b: VenueBrief) => b.site.fireStairs && b.site.floors === 'G+1' && VENUES[b.concept.venue].sqftPerSeat[0] > 0 && b.concept.service !== 'delivery';

/**
 * How many people the stairs are sized for: the seats asked for, or as many as were found to fit, and the staff.
 */
export const stairPeople = (b: VenueBrief, seatsCap = Infinity) => Math.min(b.seating.seats ?? 0, seatsCap) + b.kitchen.staffPerShift;

/** Real stair footprints for this ceiling height and this many people, ft: two flights side by side, or one straight run with a landing half way. */
export function stairSizes(b: VenueBrief, people = stairPeople(b)): { double: { w: number; len: number }; straight: { w: number; len: number } } {
  const WIDE = stairWidth(people);
  // Up to a first floor: the ceiling and the slab. A mezzanine's deck sits about half way up a tall shop.
  const risers = Math.ceil((b.site.floors === 'G+M' ? b.site.ceilingFt / 2 + 0.5 : b.site.ceilingFt + 1) / RISER);
  const up1 = (n: number) => Math.round(n * 10) / 10;
  return {
    double: { w: 2 * WIDE + WALL, len: up1((Math.ceil(risers / 2) - 1) * TREAD + WIDE) },
    straight: { w: WIDE + WALL, len: up1((risers - 2) * TREAD + WIDE) },
  };
}

/** The fire stair that suits a building this deep. */
export function fireStair(b: VenueBrief, depth: number, people?: number): { w: number; len: number; straight: boolean } {
  const s = stairSizes(b, people);
  const straight = depth >= s.straight.len + 3;
  return { ...(straight ? s.straight : s.double), straight };
}

/** Clear floor at the open end of the guests' stair, on both floors, ft. */
export const LANDING = 3.5;

/**
 * The guests' stair at its real size (with the lift beside it) for a building `W` × `H` ft, less any fire
 * stair. It runs back from the road; in a shallow, wide building it is turned to run along it.
 */
export function guestStair(b: VenueBrief, W: number, H: number, people?: number): { w: number; h: number; turned: boolean } {
  const { w, len } = stairSizes(b, people).double;
  const wide = w + (b.site.lift ? 5 : 0);
  const turned = H < 2 * len && W - len - LANDING >= 14;
  return turned ? { w: len, h: wide, turned } : { w: wide, h: len, turned };
}
