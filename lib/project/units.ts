import type { RoomRequest } from '../schema';
import type { Watch } from '../search';
import { requirementsToConstraints } from '../solver/constraints';
import { solve } from '../solver/layout';
import { M_PER_FT, type Box, type ProjectInput, type ProjectLayout, type UnitPlan } from './types';

/**
 * Unit plans: the rooms inside each flat type, drawn by the family-home planner on
 * the flat's real footprint, entered from the corridor side. One plan per distinct
 * flat (type, size and entrance side), and one two-level plan per kind of suite.
 */

const ft = (m: number) => Math.round((m / M_PER_FT) * 10) / 10;

function flatRooms(bhk: number): RoomRequest[] {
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

function suiteRooms(bhk: number): RoomRequest[] {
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

interface Job {
  key: string;
  label: string;
  carpet: number;
  box: Box;
  entry: 'N' | 'S' | 'E' | 'W';
  levels: number;
  rooms: RoomRequest[];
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
  for (const t of layout.towers) {
    for (const f of t.plate.flats) {
      const entry = f.box.y === 0 ? 'S' : 'N';
      const key = `${f.label}|${f.box.w}x${f.box.h}|${entry}`;
      if (!jobs.has(key)) jobs.set(key, { key, label: f.label, carpet: f.carpet, box: f.box, entry, levels: 1, rooms: withWishes(flatRooms(bhkOf(f.typeId)), bhkOf(f.typeId), input) });
    }
    t.suites?.lower.flats.forEach((f) => {
      if (f.typeId !== 'suite') return;
      const k = t.suites!.lower.flats.filter((x) => x.typeId === 'suite').indexOf(f);
      const entry = t.suites!.entries[k] ?? 'N';
      const key = `suite|${f.box.w}x${f.box.h}|${entry}`;
      if (!jobs.has(key)) jobs.set(key, { key, label: 'Duplex suite', carpet: f.carpet, box: f.box, entry, levels: 2, rooms: withWishes(suiteRooms(input.suites?.bhk ?? 4), 9, input) });
    });
  }
  return [...jobs.values()].sort((a, b) => b.carpet - a.carpet);
}

/** Plan one flat. `candidates` trades quality for time: 60 takes about a tenth of a second. */
export function planUnit(job: Job, candidates = 60, watch?: Watch): UnitPlan {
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
  const [plan] = solve(c, 1, candidates, watch);
  return { key: job.key, label: job.label, carpet: job.carpet, wFt, dFt, entry: job.entry, levels: job.levels, plan: { ...plan, site: [] } };
}

/** Unit plans for an option, reusing any already made (same key = same flat). */
export function planUnits(layout: ProjectLayout, input: ProjectInput, cache = new Map<string, UnitPlan>(), watchFor?: (job: Job) => Watch & { done(): unknown }): UnitPlan[] {
  return unitJobs(layout, input).map((job) => {
    const hit = cache.get(job.key);
    if (hit) return hit;
    const w = watchFor?.(job);
    const u = planUnit(job, 60, w);
    w?.done();
    cache.set(job.key, u);
    return u;
  });
}

/** Which unit plan a flat on a plate uses. */
export function unitKeyFor(f: { label: string; typeId: string; box: Box }, entry?: string): string {
  const e = entry ?? (f.box.y === 0 ? 'S' : 'N');
  return f.typeId === 'suite' ? `suite|${f.box.w}x${f.box.h}|${e}` : `${f.label}|${f.box.w}x${f.box.h}|${e}`;
}
