import { z } from 'zod';
import { ParkingMode, type ProjectInput } from './types';

/** A change to a project, from a refine message or the brief's notes. Every field optional. */
export const ProjectAdjust = z.object({
  towers: z.number().int().min(1).max(40).optional(),
  addTowers: z.number().int().min(-20).max(20).optional(),
  floors: z.number().int().min(2).max(80).optional(),
  layout: z.enum(['auto', 'back', 'middle', 'side']).optional(), // where the park goes
  openSpaceFactor: z.number().min(0.3).max(3).optional(),
  flats: z
    .array(
      z.object({
        bhk: z.number().int().min(0).max(6),
        factor: z.number().min(0).max(5).optional(), // more / fewer
        count: z.number().int().min(0).max(5000).optional(), // set exact
        addCount: z.number().int().min(-5000).max(5000).optional(),
        carpet: z.number().min(250).max(8000).optional(),
      }),
    )
    .optional(),
  parking: ParkingMode.optional(),
  amenities: z.object({ clubhouse: z.boolean(), pool: z.boolean(), play: z.boolean(), jogging: z.boolean() }).partial().optional(),
  money: z.object({ saleRate: z.number(), buildRate: z.number(), landRate: z.number(), parkingPrice: z.number() }).partial().optional(),
  rules: z.object({ baseFsi: z.number(), premiumFsi: z.number(), maxHeight: z.number(), maxCoverage: z.number(), openSpacePct: z.number() }).partial().optional(),
});
export type ProjectAdjust = z.infer<typeof ProjectAdjust>;

const NUM: Record<string, number> = { one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const num = (s: string) => NUM[s.toLowerCase()] ?? Number(s.replace(/,/g, ''));

/** Rule-based reading of common change requests; used when no model is reachable and to double-check one. */
export function heuristicAdjust(text: string): ProjectAdjust {
  const t = text.toLowerCase();
  const a: ProjectAdjust = {};
  let m: RegExpMatchArray | null;
  if ((m = t.match(/\b(add|one more|\d+ more|two more|another)\b[^.]*?\btowers?\b/))) {
    const n = t.match(/\b(\d+|one|two|three|a|an|another) (?:more )?(?:extra )?towers?/);
    a.addTowers = n ? (n[1] === 'another' ? 1 : num(n[1])) : 1;
  } else if ((m = t.match(/\b(remove|drop|one less|fewer)\b[^.]*?\btowers?\b/))) a.addTowers = -1;
  else if ((m = t.match(/\b(\d+)\s*towers?\b/))) a.towers = num(m[1]);
  if ((m = t.match(/\bg\s*\+\s*(\d+)/))) a.floors = num(m[1]) + 1;
  else if ((m = t.match(/\bstilt\s*\+\s*(\d+)/))) a.floors = num(m[1]);
  else if ((m = t.match(/\b(\d+)\s*(?:floors|storeys|stories)\b/))) a.floors = num(m[1]);
  if (/(central|middle) park|park in the (middle|centre|center)/.test(t)) a.layout = 'middle';
  else if (/park (at|to) the back|park at the rear/.test(t)) a.layout = 'back';
  else if (/park (on|along) (the|one)? ?side/.test(t)) a.layout = 'side';
  if (/(bigger|larger|more) (park|open space|garden|green)/.test(t)) a.openSpaceFactor = 1.5;
  else if (/(smaller|less) (park|open space|garden|green)/.test(t)) a.openSpaceFactor = 0.7;

  const flats: NonNullable<ProjectAdjust['flats']> = [];
  for (const mm of t.matchAll(/\b(more|fewer|less|no|remove|add (\d+))\s+(\d)\s*bhks?\b/g)) {
    const bhk = Number(mm[3]);
    if (mm[1] === 'more') flats.push({ bhk, factor: 1.4 });
    else if (mm[1] === 'fewer' || mm[1] === 'less') flats.push({ bhk, factor: 0.6 });
    else if (mm[1] === 'no' || mm[1] === 'remove') flats.push({ bhk, factor: 0 });
    else flats.push({ bhk, addCount: Number(mm[2]) });
  }
  for (const mm of t.matchAll(/\b(\d)\s*bhks?\s*(?:of|at|to|size|carpet)?\s*(\d{3,4})\s*(?:sq\.? ?ft|sqft|square feet)/g)) flats.push({ bhk: Number(mm[1]), carpet: Number(mm[2]) });
  if (flats.length) a.flats = flats;

  if (/surface parking only|only surface parking|no basement/.test(t)) a.parking = 'surface';
  else if (/stilt and basement|basement and stilt/.test(t)) a.parking = 'stilt+basement';
  else if (/\bbasement parking\b|parking in (the )?basement/.test(t)) a.parking = 'basement';
  else if (/\bstilt parking\b|parking (on|under) stilts?/.test(t)) a.parking = 'stilt';

  const am: NonNullable<ProjectAdjust['amenities']> = {};
  for (const [k, re] of [
    ['pool', /pool|swimming/],
    ['clubhouse', /club ?house|community hall/],
    ['play', /play ?(area|ground)|kids/],
    ['jogging', /jogging|walking track/],
  ] as const) {
    if (!re.test(t)) continue;
    am[k] = !new RegExp(`(no|remove|without|drop)\\s+(the\\s+)?[a-z ]{0,12}${re.source}`).test(t);
  }
  if (Object.keys(am).length) a.amenities = am;

  const money: NonNullable<ProjectAdjust['money']> = {};
  if ((m = t.match(/sale (?:rate|price)[^\d]{0,12}(\d[\d,]*)/))) money.saleRate = num(m[1]);
  if ((m = t.match(/(?:construction|build(?:ing)?) (?:cost|rate)[^\d]{0,12}(\d[\d,]*)/))) money.buildRate = num(m[1]);
  if ((m = t.match(/land (?:cost|rate|price)[^\d]{0,12}(\d[\d,]*)/))) money.landRate = num(m[1]);
  if (Object.keys(money).length) a.money = money;

  const rules: NonNullable<ProjectAdjust['rules']> = {};
  if ((m = t.match(/premium fsi[^\d]{0,8}(\d+(?:\.\d+)?)/))) rules.premiumFsi = Number(m[1]);
  else if ((m = t.match(/\b(?:fsi|far)[^\d]{0,8}(\d+(?:\.\d+)?)/))) rules.baseFsi = Number(m[1]);
  if ((m = t.match(/(?:max(?:imum)? )?height[^\d]{0,12}(\d+)\s*m\b/))) rules.maxHeight = Number(m[1]);
  if (Object.keys(rules).length) a.rules = rules;
  return a;
}

/** Apply a change. `towersNow` is the tower count of the current best option, for "add one more tower". */
export function applyAdjust(input: ProjectInput, a: ProjectAdjust, towersNow?: number): ProjectInput {
  const next: ProjectInput = structuredClone(input);
  if (a.towers) next.towers = a.towers;
  if (a.addTowers) next.towers = Math.max(1, (input.towers ?? towersNow ?? 1) + a.addTowers);
  if (a.floors) next.floors = Math.max(2, Math.min(80, a.floors));
  if (a.layout) next.layout = a.layout;
  if (a.openSpaceFactor) next.rules.openSpacePct = Math.max(5, Math.min(40, Math.round(input.rules.openSpacePct * a.openSpaceFactor)));
  for (const f of a.flats ?? []) {
    const type = next.flats.find((x) => x.bhk === f.bhk);
    if (!type) {
      if ((f.addCount ?? 0) > 0 || (f.count ?? 0) > 0 || (f.factor ?? 0) > 0) {
        const byCount = next.flats.some((x) => (x.count ?? 0) > 0);
        next.flats.push({ id: `${f.bhk}bhk`, label: f.bhk >= 5 ? 'Penthouse' : `${f.bhk}BHK`, bhk: f.bhk, carpet: f.carpet ?? [650, 650, 1050, 1450, 2100, 3200, 3200][f.bhk], ...(byCount ? { count: f.count ?? f.addCount ?? 20 } : { share: 20 }) });
      }
      continue;
    }
    if (f.carpet) type.carpet = f.carpet;
    if (f.count !== undefined) type.count = f.count;
    if (f.addCount) type.count = Math.max(0, (type.count ?? 0) + f.addCount);
    if (f.factor !== undefined) {
      if ((type.count ?? 0) > 0 || next.flats.some((x) => (x.count ?? 0) > 0)) type.count = Math.round((type.count ?? 0) * f.factor);
      else type.share = Math.round((type.share ?? 0) * f.factor);
    }
  }
  next.flats = next.flats.filter((f) => (f.count ?? 0) > 0 || (f.share ?? 0) > 0);
  if (!next.flats.length) next.flats = input.flats;
  if (a.parking) next.parking = a.parking;
  if (a.amenities) next.amenities = { ...next.amenities, ...a.amenities };
  if (a.money) next.money = { ...next.money, ...a.money };
  if (a.rules) next.rules = { ...next.rules, ...a.rules };
  return next;
}

export function describeAdjust(a: ProjectAdjust): string[] {
  const out: string[] = [];
  if (a.towers) out.push(`${a.towers} towers`);
  if (a.addTowers) out.push(`${a.addTowers > 0 ? `${a.addTowers} more` : `${-a.addTowers} fewer`} tower${Math.abs(a.addTowers) > 1 ? 's' : ''}`);
  if (a.floors) out.push(`${a.floors} floors`);
  if (a.layout && a.layout !== 'auto') out.push(`park ${a.layout === 'middle' ? 'in the middle' : a.layout === 'back' ? 'at the back' : 'along one side'}`);
  if (a.openSpaceFactor) out.push(a.openSpaceFactor > 1 ? 'bigger park' : 'smaller park');
  for (const f of a.flats ?? []) {
    const n = `${f.bhk}BHK`;
    if (f.carpet) out.push(`${n} at ${f.carpet} sq ft`);
    if (f.count !== undefined) out.push(`${f.count} × ${n}`);
    if (f.addCount) out.push(`${f.addCount > 0 ? '+' : ''}${f.addCount} ${n}`);
    if (f.factor !== undefined) out.push(f.factor === 0 ? `no ${n}` : f.factor > 1 ? `more ${n}` : `fewer ${n}`);
  }
  if (a.parking) out.push(`${a.parking} parking`);
  for (const [k, v] of Object.entries(a.amenities ?? {})) out.push(`${v ? 'with' : 'no'} ${k}`);
  for (const [k, v] of Object.entries(a.money ?? {})) out.push(`${k.replace(/Rate/, ' rate').replace('saleRate', 'sale rate')} ₹${Number(v).toLocaleString('en-IN')}`);
  for (const [k, v] of Object.entries(a.rules ?? {})) out.push(`${k} ${v}`);
  return out;
}

export function isEmptyAdjust(a: ProjectAdjust) {
  return describeAdjust(a).length === 0;
}
