import type { VenuePlan } from './furnish';
import { lakh } from './program';
import type { VenueBrief } from './types';

/**
 * The explainer (docs/phase-3-hospitality-plan.md, 3a.5, agent 9): what was planned, what was
 * traded off and what to watch, in plain words. Built from the plan itself, so it is always there
 * and always agrees with the drawing; no model needed.
 */
export interface VenueExplanation {
  /** What was planned, in a few sentences. */
  summary: string;
  /** What gave way to what. */
  tradeoffs: string[];
  /** What to check or fix before building. */
  risks: string[];
}

/** The venue as a noun: "a casual dining restaurant", not "a casual dining". */
export const NOUN: Record<string, string> = { cafe: 'café', qsr: 'quick-service restaurant', casual_dining: 'casual dining restaurant', cloud_kitchen: 'cloud kitchen', fine_dining: 'fine dining restaurant', bar: 'bar', food_court: 'food-court stall', banquet: 'banquet hall' };
const SIDE = { N: 'north', E: 'east', S: 'south', W: 'west' } as const;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function explainVenue(b: VenueBrief, plan: VenuePlan, notes: string[] = []): VenueExplanation {
  const { program: pr, layout: L, furnished: F } = plan;
  const where = b.site.kind === 'plot' ? 'plot' : 'space';
  const indoor = pr.front + pr.kitchen + pr.back || 1;
  const kPct = Math.round((pr.kitchen / indoor) * 100);
  const hoodItems = F.items.filter((i) => i.hood).length;
  const hoodLen = Math.round(F.hoods.reduce((s, h) => s + Math.max(h.w, h.h), 0));
  const upper = L.upper ? (L.upper.kind === 'mezzanine' ? 'the mezzanine' : 'the first floor') : null;
  const svc = b.site.serviceSide ? `the service entrance on the ${SIDE[b.site.serviceSide]}` : 'the back wall';

  // ── Summary.
  const s: string[] = [];
  if (pr.seats > 0) {
    const extra = [F.seats.upstairs && upper ? `${F.seats.upstairs} of them on ${upper}` : '', F.seats.privateDining ? `${F.seats.privateDining} more in private dining` : '', F.seats.outdoor ? `${F.seats.outdoor} outside` : ''].filter(Boolean);
    s.push(`A ${NOUN[b.concept.venue]} for ${F.seats.placed} seats${extra.length ? ` (${extra.join(', ')})` : ''} on a ${b.site.width} × ${b.site.depth} ft ${where}.`);
  } else s.push(`A ${NOUN[b.concept.venue]} on a ${b.site.width} × ${b.site.depth} ft ${where}: all kitchen, with a pickup counter for riders.`);
  s.push(`The kitchen takes ${pr.kitchen.toLocaleString('en-IN')} sq ft (${kPct}% of the floor) against ${svc}, so food moves one way: receiving, stores, prep, the hot line, then the ${pr.seats > 0 ? 'pass to the dining room' : 'packing counter'}.`);
  if (hoodItems) s.push(`${plural(hoodItems, 'cooking item')} stand in one line under ${hoodLen} ft of hood.`);
  if (b.site.kind === 'plot' && (F.parking.cars || F.parking.twoWheelers)) s.push(`Parking for ${plural(F.parking.cars, 'car')} and ${plural(F.parking.twoWheelers, 'two-wheeler')} at the ${b.guests.parking.where === 'basement' ? 'basement' : b.guests.parking.where}.`);
  const m = pr.money;
  s.push(m.profit > 0 && m.paybackMonths ? `Setup about ₹${lakh(m.setup)}, paid back in about ${m.paybackMonths} months at ${b.money.occupancyPct}% occupancy.` : `Setup about ₹${lakh(m.setup)}; at ${b.money.occupancyPct}% occupancy it does not cover its running costs yet.`);

  // ── Trade-offs.
  const t: string[] = [];
  if (notes.length) t.push(`From your notes: ${notes.join(', ')}.`);
  const given = gaveUpText(plan);
  if (given) t.push(given);
  const asked = b.seating.seats;
  if (asked !== null && pr.seats < asked) {
    const parkingBig = b.site.kind === 'plot' && pr.parking.sqft > pr.footprint * 0.25;
    t.push(`${asked} seats were asked for; ${pr.seats} fit. ${parkingBig ? `Parking takes ${Math.round((pr.parking.sqft / pr.footprint) * 100)}% of the plot, and every extra seat needs more of it` : 'More seats need a bigger kitchen and more washrooms too'}, so a bigger space${b.site.floors === 'G' ? ', an upper floor' : ''}${parkingBig ? ' or basement parking' : ''} would let more fit.`);
  }
  if (F.seats.reason && F.seats.placed >= F.seats.target && F.seats.reason.startsWith('Met')) t.push(F.seats.reason.replace(/^Met, with/, 'Some seats are'));
  if (upper && b.site.lift) t.push(`The stair and lift by the entrance take ${pr.zones.filter((z) => z.zone === 'stair' && !z.floor).reduce((x, z) => x + z.sqft, 0)} sq ft on each floor.`);
  else if (upper) t.push(`Without a lift, the accessible table and toilet stay on the ground floor; ${upper} is reached by the stair only.`);
  if (b.concept.separateVegNonveg && b.concept.food === 'both') t.push('Separate veg and non-veg prep rooms cost some kitchen floor but keep the two apart.');
  if (b.kitchen.coldStore === 'walk_in') t.push('A walk-in cold room takes more floor than reach-in fridges, but holds a week of stock.');
  if (b.concept.openKitchen && pr.seats > 0) t.push('The open kitchen puts the pass on the dining room, so guests see the line; keep it clean and quiet.');

  // ── Risks.
  const r: string[] = [];
  for (const c of [...L.checks, ...F.checks]) if (!c.ok) r.push(`${c.label}: ${c.detail}`);
  // Warnings the trade-offs already explain are not repeated.
  for (const w of pr.warnings) if (!/seats asked|without a lift/i.test(w) && !r.some((x) => x.includes(w))) r.push(w);
  if (b.concept.alcohol) r.push('A liquor licence has its own layout rules (bar placement, distance from schools and places of worship); check the state excise rules before fixing the bar.');
  if (b.kitchen.gas === 'lpg') r.push('An LPG cylinder bank needs a ventilated enclosure outside, and approval for the quantity stored.');
  r.push('Fire exits, the hood duct route and the washroom counts need sign-off from the local fire and health authorities.');

  return { summary: s.join(' '), tradeoffs: t, risks: r };
}

export interface VenueProblem {
  label: string;
  detail: string;
}

/** What is wrong with this plan: every failed check, then any warning a failed check does not already cover. Shown beside the drawing, never only inside "More info". */
export function venueProblems(plan: VenuePlan): VenueProblem[] {
  const failed = [...plan.layout.checks, ...plan.furnished.checks].filter((c) => !c.ok);
  const has = (id: string) => failed.some((c) => c.id === id);
  const out: VenueProblem[] = failed.map((c) => ({ label: c.label, detail: c.detail }));
  for (const w of plan.program.warnings) {
    // A choice, explained with the trade-offs.
    if (/without a lift/i.test(w)) continue;
    if (/seats asked/i.test(w) && has('seat_target')) continue;
    if (/car space|parking/i.test(w) && has('parking')) continue;
    const at = w.search(/[:.] /);
    out.push(at > 0 && at < 120 ? { label: w.slice(0, at), detail: w.slice(at + 2) } : { label: w.replace(/\.$/, ''), detail: '' });
  }
  // A space too small to seat anyone explains the rest, so it comes first.
  return out.sort((x, y) => Number(/is too small for/.test(y.label)) - Number(/is too small for/.test(x.label)));
}

/** What a small space made the plan give up, as a sentence; null when it kept everything. */
export function gaveUpText(plan: VenuePlan): string | null {
  const g = plan.gaveUp;
  if (!g.length) return null;
  const list = g.length === 1 ? g[0] : `${g.slice(0, -1).join('; ')}; and ${g[g.length - 1]}`;
  return `To make room for ${plan.furnished.seats.placed} seats, ${list}.`;
}
