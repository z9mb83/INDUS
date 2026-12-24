import type { RoomRequest } from '../schema';
import type { Watch } from '../search';
import { requirementsToConstraints } from '../solver/constraints';
import { solve } from '../solver/layout';
import { flatArrangements } from './flat';
import { suiteArrangements } from './suite';
import { addBalconies } from './balcony';
import { M_PER_FT, type Box, type ProjectInput, type ProjectLayout, type Tower, type UnitPlan } from './types';

/**
 * Unit plans: the rooms inside each flat type, drawn by the family-home planner on
 * the flat's real footprint, entered from the corridor side. One plan per distinct
 * flat (type, size and entrance side), and one two-level plan per kind of suite.
 */

/** The wall away from the corridor, for flats saved without their outside walls. */
const outerWall = (b: Box): ('N' | 'E' | 'S' | 'W')[] => [b.y === 0 ? 'N' : 'S'];

const ft = (m: number) => Math.round((m / M_PER_FT) * 10) / 10;

export function flatRooms(bhk: number): RoomRequest[] {
  if (bhk <= 0)
    return [
      { type: 'living', label: 'Studio', size: 'large' },
      { type: 'kitchen', size: 'small' },
      { type: 'bathroom', size: 'small' },
    ];
  const rooms: RoomRequest[] = [
    { type: 'living', size: 'medium' },
    { type: 'kitchen', size: 'medium' },
    ...(bhk >= 2 ? [{ type: 'dining' as const, size: 'medium' as const }] : []),
    { type: 'master_bedroom', size: 'medium', attachedBath: true },
  ];
  for (let i = 1; i < bhk; i++) rooms.push({ type: 'bedroom', size: 'medium', attachedBath: i === 1 && bhk >= 3 });
  rooms.push({ type: 'bathroom', size: 'small' });
  if (bhk >= 3) rooms.push({ type: 'utility', size: 'small' });
  return rooms;
}

export function suiteRooms(bhk: number): RoomRequest[] {
  const rooms: RoomRequest[] = [
    { type: 'living', size: 'large' },
    { type: 'dining', size: 'medium' },
    { type: 'kitchen', size: 'medium' },
    { type: 'study', label: 'Home office', size: 'medium' },
    { type: 'toilet', label: 'Powder room', size: 'small' },
    { type: 'utility', size: 'small' },
    { type: 'master_bedroom', size: 'large', attachedBath: true },
  ];
  for (let i = 1; i < bhk; i++) rooms.push({ type: 'bedroom', size: 'medium', attachedBath: true });
  return rooms;
}

export interface Job {
  key: string;
  label: string;
  carpet: number;
  box: Box;
  entry: 'N' | 'S' | 'E' | 'W';
  levels: number;
  open: ('N' | 'E' | 'S' | 'W')[]; // outside walls
  rooms: RoomRequest[];
  balcony?: { depth: number; bhk: number }; // ft
}

/** The builder's room-size wishes ("bigger master bedroom in 3BHK") applied to a room list. */
function withWishes(rooms: RoomRequest[], bhk: number, input: ProjectInput): RoomRequest[] {
  const wishes = (input.unitRooms ?? []).filter((w) => w.bhk === undefined || w.bhk === bhk);
  if (!wishes.length) return rooms;
  return rooms.map((r) => {
    const w = [...wishes].reverse().find((x) => x.room === r.type);
    return w ? { ...r, size: w.size } : r;
  });
}

/** Every distinct flat and suite in an option, biggest first. */
export function unitJobs(layout: ProjectLayout, input: ProjectInput): Job[] {
  const jobs = new Map<string, Job>();
  const bhkOf = (typeId: string) => input.flats.find((f) => f.id === typeId)?.bhk ?? 2;
  // A site too tight for balconies was planned without them, so its flats are drawn without them too.
  const balcony = (bhk: number) => input.balcony && layout.areas.balconySqft ? { depth: input.balcony.depth, bhk } : undefined;
  for (const t of layout.towers) {
    for (const f of t.plate.flats) {
      const entry = f.box.y === 0 ? 'S' : 'N';
      const key = unitKeyFor(f);
      const open = f.open ?? outerWall(f.box);
      if (!jobs.has(key)) jobs.set(key, { key, label: f.label, carpet: f.carpet, box: f.box, entry, levels: 1, open, rooms: withWishes(flatRooms(bhkOf(f.typeId)), bhkOf(f.typeId), input), balcony: balcony(bhkOf(f.typeId)) });
    }
    t.suites?.lower.flats.forEach((f) => {
      if (f.typeId !== 'suite') return;
      const k = t.suites!.lower.flats.filter((x) => x.typeId === 'suite').indexOf(f);
      const entry = t.suites!.entries[k] ?? 'N';
      const key = unitKeyFor(f, entry);
      if (!jobs.has(key)) jobs.set(key, { key, label: 'Duplex suite', carpet: f.carpet, box: f.box, entry, levels: 2, open: f.open ?? outerWall(f.box), rooms: withWishes(suiteRooms(input.suites?.bhk ?? 4), 9, input), balcony: balcony(input.suites?.bhk ?? 4) });
    });
  }
  return [...jobs.values()].sort((a, b) => b.carpet - a.carpet);
}

/** Plan one flat. `candidates` trades quality for time: 120 takes about a quarter of a second. */
export function planUnit(job: Job, candidates = 120, watch?: Watch): UnitPlan {
  const wFt = ft(job.box.w);
  const dFt = ft(job.box.h);
  // The family planner's plot is entered from its road side; east/west entries swap the plot's axes.
  const ns = job.entry === 'N' || job.entry === 'S';
  const plot = { width: ns ? wFt : dFt, depth: ns ? dFt : wFt, roadSide: job.entry, floors: job.levels };
  const c = requirementsToConstraints({
    plot,
    setbacks: { front: 0, rear: 0, left: 0, right: 0 },
    rooms: job.rooms,
    lawn: 'none',
    parkingCars: 0,
    parkingSeparateFromLawn: false,
    vastu: 'off',
    wishes: [],
  });
  const cons = { ...c, openSides: job.open };
  // Suites and larger flats have a planned scheme of their own; a few free candidates stay in the running for odd shapes.
  const given = job.levels > 1 ? suiteArrangements(cons) : flatArrangements(cons);
  const [plan] = solve(cons, 1, given.length ? 40 : candidates, watch, given);
  const side = job.open.find((s): s is 'N' | 'S' => s === 'N' || s === 'S');
  const made = job.balcony && side ? addBalconies(plan, side, job.balcony.depth, job.balcony.bhk) : plan;
  return { key: job.key, label: job.label, carpet: job.carpet, wFt, dFt, entry: job.entry, levels: job.levels, open: job.open, plan: { ...made, site: [] } };
}

/** Unit plans for an option, reusing any already made (same key = same flat). */
export function planUnits(layout: ProjectLayout, input: ProjectInput, cache = new Map<string, UnitPlan>(), watchFor?: (job: Job) => Watch & { done(): unknown }): UnitPlan[] {
  return unitJobs(layout, input).map((job) => {
    const hit = cache.get(job.key);
    if (hit) return hit;
    const w = watchFor?.(job);
    const u = planUnit(job, job.levels > 1 ? 200 : 120, w);
    w?.done();
    cache.set(job.key, u);
    return u;
  });
}

/** Draw one flat that is not in the cache yet; false when all are there. Lets a screen draw them one at a time. */
export function planNextUnit(layout: ProjectLayout, input: ProjectInput, cache: Map<string, UnitPlan>): boolean {
  const job = unitJobs(layout, input).find((j) => !cache.has(j.key));
  if (job) cache.set(job.key, planUnit(job, job.levels > 1 ? 200 : 120));
  return !!job;
}

/** The balconies on one floor of a tower, taken from its flat plans, in the floor plate's own frame (m). */
export function plateBalconies(t: Tower, level: 'typical' | 'lower' | 'upper', units?: Map<string, UnitPlan>): Box[] {
  const flats = (level === 'typical' || !t.suites ? t.plate : t.suites[level]).flats;
  const suites = flats.filter((f) => f.typeId === 'suite');
  return flats.flatMap((f) => {
    const u = units?.get(unitKeyFor(f, f.typeId === 'suite' ? t.suites?.entries[suites.indexOf(f)] : undefined));
    return (u?.plan.floors[level === 'upper' && u.levels > 1 ? 1 : 0]?.balconies ?? []).map((b) => {
      const h = b.h * M_PER_FT;
      return { x: f.box.x + b.x * M_PER_FT, y: b.side === 'N' ? f.box.y - h : f.box.y + f.box.h, w: b.w * M_PER_FT, h };
    });
  });
}

/** The same balconies where they stand on the site. */
export function siteBalconies(t: Tower, level: 'typical' | 'lower' | 'upper', units?: Map<string, UnitPlan>): Box[] {
  const { x, y, w } = t.box;
  return plateBalconies(t, level, units).map((b) => (t.rotated ? { x: x + w - b.y - b.h, y: y + b.x, w: b.h, h: b.w } : { ...b, x: x + b.x, y: y + b.y }));
}

/** Which unit plan a flat on a plate uses. */
export function unitKeyFor(f: { label: string; typeId: string; box: Box; open?: string[] }, entry?: string): string {
  const e = entry ?? (f.box.y === 0 ? 'S' : 'N');
  // A flat at the end of the block has a second outside wall, so it gets a plan of its own.
  const open = (f.open ?? outerWall(f.box)).join('');
  return `${f.typeId === 'suite' ? 'suite' : f.label}|${f.box.w}x${f.box.h}|${e}|${open}`;
}
