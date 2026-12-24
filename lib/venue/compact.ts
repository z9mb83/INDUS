import { VENUES, type VenueBrief } from './types';

/**
 * Small spaces. The kitchen, the service rooms and the parking are sized first and the seats get what
 * is left, so in a small space a restaurant could end up with none. These steps give floor back to the
 * dining room, the easiest to live with first. `planVenue` takes only as many as it needs and says which.
 *
 * Never touched: the cuisines, separate veg and non-veg prep, any number of cars the user typed,
 * and the menu when the user asked to keep it (`kitchen.keepMenu`).
 */
export interface CompactStep {
  id: string;
  /** What changed, to follow "To keep a dining room, ". */
  says: (b: VenueBrief, asked: VenueBrief) => string;
  /** Steps about the same thing share this, so only the last is told. */
  about?: string;
  /** The brief with the step taken, or null when there is nothing to give up. */
  take: (b: VenueBrief) => VenueBrief | null;
  /** The step merges service rooms, which the brief has no word for. */
  mergeRooms?: boolean;
  /** The step moves the staff's own rooms to the first floor. */
  staffUp?: boolean;
  /** Cities ask for parking, so it goes only when the seats are still far short. */
  parking?: boolean;
}

const edit = (b: VenueBrief, f: (d: VenueBrief) => void): VenueBrief => {
  const d = structuredClone(b);
  f(d);
  return d;
};
const smaller = (b: VenueBrief, from: 'large' | 'medium', to: 'medium' | 'small', staff: number) =>
  b.kitchen.menu !== from || b.kitchen.keepMenu
    ? null
    : edit(b, (d) => {
        d.kitchen.menu = to;
        d.kitchen.staffPerShift = Math.min(d.kitchen.staffPerShift, staff);
      });

/** Parking that takes ground from the building. */
const ownParking = (b: VenueBrief) => b.site.kind === 'plot' && b.guests.parking.on && b.guests.parking.where !== 'basement';

export const COMPACT_STEPS: CompactStep[] = [
  {
    id: 'upstairs',
    says: (b) => `the ${b.concept.venue === 'cafe' ? 'staff room is' : 'office and staff room are'} on the first floor${b.site.fireStairs ? '' : ', up the same stair as the guests'}`,
    take: (b) => (b.site.floors === 'G+1' ? b : null),
    staffUp: true,
  },
  { id: 'rooms', says: () => 'the office shares the staff room', take: (b) => (b.concept.venue === 'cafe' ? null : b), mergeRooms: true },
  { id: 'waiting', says: () => 'there is no separate waiting area', take: (b) => (b.seating.waiting ? edit(b, (d) => void (d.seating.waiting = false)) : null) },
  { id: 'cold', says: () => 'upright fridges replace the walk-in cold room', take: (b) => (b.kitchen.coldStore === 'walk_in' ? edit(b, (d) => void (d.kitchen.coldStore = 'reach_in')) : null) },
  { id: 'medium', says: (b) => `the menu is medium instead of large, with ${Math.min(b.kitchen.staffPerShift, 8)} staff a shift`, about: 'menu', take: (b) => smaller(b, 'large', 'medium', 8) },
  { id: 'dishes', says: () => 'dishes are washed at a sink instead of a machine', take: (b) => (b.kitchen.dishwash === 'machine' ? edit(b, (d) => void (d.kitchen.dishwash = 'manual')) : null) },
  { id: 'garbage', says: () => 'bins stand by the service door instead of in a garbage room', take: (b) => (b.kitchen.garbageRoom ? edit(b, (d) => void (d.kitchen.garbageRoom = false)) : null) },
  { id: 'small', says: (b, asked) => `the menu is small instead of ${asked.kitchen.menu}, with ${Math.min(b.kitchen.staffPerShift, 6)} staff a shift`, about: 'menu', take: (b) => smaller(b, 'medium', 'small', 6) },
  {
    id: 'cars',
    says: () => 'there is no car parking, only two-wheelers',
    take: (b) => (ownParking(b) && b.guests.parking.cars === null ? edit(b, (d) => void (d.guests.parking.cars = 0)) : null),
    parking: true,
  },
  {
    id: 'parking',
    says: () => 'there is no parking on the plot',
    take: (b) => (ownParking(b) && b.guests.parking.cars === 0 && b.guests.parking.twoWheelers === null ? edit(b, (d) => void (d.guests.parking.on = false)) : null),
    about: 'cars',
    parking: true,
  },
];

/** Does this venue seat guests of its own? */
export const seatsGuests = (b: VenueBrief) => VENUES[b.concept.venue].sqftPerSeat[0] > 0 && b.concept.service !== 'delivery' && b.seating.seats !== 0;

/** An upper floor adds less than its size: the stair and its washrooms take some. */
const FLOORS = { G: 1, 'G+M': 1.3, 'G+1': 1.7 } as const;

/** Below this a restaurant is not worth opening: about a seat for every 75 sq ft of floor, and never under 12. */
export const seatGoal = (b: VenueBrief) => Math.min(b.seating.seats ?? Infinity, Math.max(12, Math.round((b.site.width * b.site.depth * FLOORS[b.site.floors]) / 75)));

/** Parking goes only below this many seats: cities ask for it, so an upper floor does not raise the bar. */
export const parkingGoal = (b: VenueBrief) => 0.6 * seatGoal({ ...b, site: { ...b.site, floors: 'G' } });

/** Fewer than this is a counter, not a dining room. */
export const FEW_SEATS = 8;

/** The size, about the same shape, at which `seatsAt` reaches `seats`; null if none sensible does. `guess` is a quick estimate that skips hopeless sizes. */
export function sizeFor(b: VenueBrief, seats: number, guess: (b: VenueBrief) => number, seatsAt: (b: VenueBrief) => number): { width: number; depth: number } | null {
  const five = (n: number) => Math.ceil(n / 5) * 5;
  let last = '';
  for (let k = 1.05; k <= 3; k += 0.05) {
    const d = edit(b, (x) => {
      x.site.width = five(b.site.width * k);
      x.site.depth = five(b.site.depth * k);
      x.seating.seats = seats;
    });
    const size = `${d.site.width}x${d.site.depth}`;
    if (size === last) continue;
    last = size;
    if (guess(d) >= seats && seatsAt(d) >= seats) return { width: d.site.width, depth: d.site.depth };
  }
  return null;
}
