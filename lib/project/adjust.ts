import { z } from 'zod';
import { BALCONY_OVER, DEFAULT_BALCONY, DEFAULT_SHOPS, DEFAULT_SUITES } from './regs';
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
  suites: z.object({ perTower: z.number().int().min(0).max(4), carpet: z.number().min(1500).max(12000), bhk: z.number().int().min(3).max(6) }).partial().optional(),
  shops: z
    .object({ on: z.boolean(), sharePct: z.number().min(0).max(40), sizeFactor: z.number().min(0.3).max(3), anchor: z.number().min(0).max(60000), floors: z.number().int().min(1).max(3) })
    .partial()
    .optional(),
  balcony: z.object({ on: z.boolean(), depth: z.number().min(3).max(8), deeper: z.number().min(-3).max(3), over: z.number().min(0).max(2) }).partial().optional(), // depth in ft; over = m over the setback
  rooms: z.array(z.object({ bhk: z.number().int().min(0).max(9).optional(), room: z.enum(['master_bedroom', 'bedroom', 'living', 'kitchen', 'dining', 'bathroom']), size: z.enum(['small', 'medium', 'large']) })).optional(),
});
export type ProjectAdjust = z.infer<typeof ProjectAdjust>;

const NUM: Record<string, number> = { one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const num = (s: string) => NUM[s.toLowerCase()] ?? Number(s.replace(/,/g, ''));

/** Rule-based reading of common change requests; used when no model is reachable and to double-check one. */
/**
 * Keep only the parts of a model's reading that the request actually talks about.
 * Models like to fill in every field (rules, money, park size) with their own guesses,
 * which can quietly make the land unbuildable. A field survives only if its topic is mentioned.
 */
const TOPICS: Record<keyof ProjectAdjust, RegExp> = {
  // Counts are checked against the number itself in keepAsked; here only the topic.
  towers: /tower|block|building/i,
  addTowers: /\b(more|fewer|less|add|another|extra|remove|drop)\b[^.,;]{0,16}\b(towers?|blocks?|buildings?)\b|\b(towers?|blocks?)\b[^.,;]{0,16}\b(more|fewer|less)\b/i,
  floors: /floor|storey|story|g\s*\+|tall|height/i,
  layout: /\b(middle|centre|center|central|back|rear|side|corner)\b/i,
  // A size word and the park in the same short phrase ("bigger park", "make the park smaller"), not "park, more 3BHK".
  openSpaceFactor: /\b(bigger|larger|more|smaller|less|reduce|increase|grow|shrink)\b[^.,;]{0,24}\b(park|garden|green|open space)|\b(park|garden|green|open space)\b[^.,;]{0,24}\b(bigger|larger|more|smaller|less|reduce|increase)\b/i,
  flats: /bhk|flat|apartment|unit|home/i,
  parking: /parking|basement|stilt|\bcars?\b/i,
  amenities: /club|pool|swim|play|jog|amenit|gym/i,
  money: /\brates?\b|price|cost|₹|\brs\b|rupee|lakh|crore|per sq/i,
  rules: /fsi|\bfar\b|height limit|max(imum)? height|coverage|open space %|setback|bylaw|rule/i,
  suites: /suite|penthouse|duplex/i,
  shops: /shop|retail|commercial|supermarket|market|\bstores?\b/i,
  balcony: /balcon|sit-?out/i,
  rooms: /bedroom|living|kitchen|dining|bath|room/i,
};

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

/** Is this count written in the request ("6 towers", "six towers", "G+15" for 16 floors)? */
function says(text: string, n: number, gPlus = false): boolean {
  const t = text.toLowerCase();
  if (new RegExp(`\\b${n}\\b`).test(t) || (WORDS[n] && new RegExp(`\\b${WORDS[n]}\\b`).test(t))) return true;
  return gPlus && new RegExp(`g\\s*\\+\\s*${n - 1}\\b`).test(t);
}

export function keepAsked(adj: ProjectAdjust, text: string): ProjectAdjust {
  const out: ProjectAdjust = {};
  for (const [k, v] of Object.entries(adj) as [keyof ProjectAdjust, unknown][]) {
    if (v === undefined || !TOPICS[k]?.test(text)) continue;
    // "Premium towers" is not "4 towers": a count stays only if that number is in the request.
    if (k === 'towers' && !says(text, v as number)) continue;
    if (k === 'floors' && !says(text, v as number, true)) continue;
    (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

export function heuristicAdjust(text: string): ProjectAdjust {
  let t = text.toLowerCase();
  const a: ProjectAdjust = {};
  let m: RegExpMatchArray | null;

  // Shops first, and their floors taken out, so "shops on 2 floors" is not read as the towers' floors.
  const shops: NonNullable<ProjectAdjust['shops']> = {};
  if ((m = t.match(/\b(?:shops?|shopping block|commercial|retail)\b[^.]{0,20}?\b(?:g\s*\+\s*(\d)|(\d)\s*(?:floors?|storeys?|levels?))/))) {
    shops.floors = m[1] ? num(m[1]) + 1 : num(m[2]);
    t = t.replace(m[0], ' shops ');
  }
  if (/\b(no|remove|drop|without)\s+(the\s+)?(shops?|shopping( block)?|commercial|retail)\b/.test(t)) shops.on = false;
  else if (/\b(add|with|include|want)\s+(a\s+|some\s+)?(shops?|shopping( block)?|commercial( block)?|retail)\b/.test(t)) shops.on = true;
  if ((m = t.match(/(\d+(?:\.\d+)?)\s*%\s*(?:of\s+(?:the\s+)?(?:fsi|area)\s+)?(?:as\s+)?(?:commercial|shops?|retail)/)) || (m = t.match(/(?:commercial|shops?|retail)\s*(?:share|area)?\s*(?:of|at|to)?\s*(\d+(?:\.\d+)?)\s*%/))) {
    shops.sharePct = Math.min(40, Number(m[1]));
    shops.on = true;
  }
  if (/(bigger|larger) shops/.test(t)) shops.sizeFactor = 1.5;
  else if (/smaller shops/.test(t)) shops.sizeFactor = 0.7;
  if (/\b(no|remove|without)\s+(the\s+)?(supermarket|anchor|hypermarket)/.test(t)) shops.anchor = 0;
  else if (/\b(supermarket|anchor store|hypermarket)\b/.test(t)) {
    shops.anchor = (m = t.match(/(\d[\d,]{2,})\s*(?:sq\.? ?ft|sqft)\s*(?:supermarket|anchor|hypermarket)|(?:supermarket|anchor store|hypermarket)\s*(?:of)?\s*(\d[\d,]{2,})/)) ? num(m[1] ?? m[2]) : 8000;
    shops.on = true;
  }
  if (Object.keys(shops).length) a.shops = shops;

  if (/\bbalcon(?:y|ies)\b/.test(t)) {
    const b: NonNullable<ProjectAdjust['balcony']> = {};
    // "let balconies hang over the setback", "balconies 1.2 m into the setback", "keep balconies out of the setback"
    const s = t.match(/balcon(?:y|ies)(?:[^.;]|\.(?=\d))*?setbacks?|setbacks?(?:[^.;]|\.(?=\d))*?balcon(?:y|ies)/);
    if (s) {
      const before = t.slice(Math.max(0, s.index! - 24), s.index!).split(/[.,;]/).pop()!;
      const after = s[0] + t.slice(s.index! + s[0].length).split(/[;,]|\.(?!\d)/)[0].slice(0, 24);
      const from = before + after;
      const far = after.match(/(\d+(?:\.\d+)?)\s*(-?\s*(?:ft|feet|foot|')|m\b|met(?:er|re)s?)/);
      if (/\b(no|not|don't|dont|never|without|stop|out of|off|inside|within|clear of)\b/.test(from.replace(far?.[0] ?? '', ''))) b.over = 0;
      else if (/\b(over|into|in|onto|above|beyond|past|allow|let|use)\b/.test(from)) b.over = Math.min(2, far ? Math.round(Number(far[1]) * (/^m/.test(far[2].trim()) ? 1 : 0.3048) * 100) / 100 : BALCONY_OVER);
      // What is left may still ask for the balconies themselves ("add 6 ft balconies over the setback").
      t = t.replace(after, /\b(no|without)\s+$/.test(before) ? ' ' : ' balconies ');
    }
    // "6 ft balconies", "balconies 1.5 m deep"
    const d = t.match(/(\d+(?:\.\d+)?)\s*(-?\s*(?:ft|feet|foot|')|m\b|met(?:er|re)s?)[^.,;\d]{0,14}balcon(?:y|ies)|balcon(?:y|ies)[^.,;\d]{0,20}(\d+(?:\.\d+)?)\s*(-?\s*(?:ft|feet|foot|')|m\b|met(?:er|re)s?)/);
    if (/\b(no|remove|drop|without|delete)\s+(?:(?:the|any|all)\s+)*balcon/.test(t)) b.on = false;
    else if (d) b.depth = Math.max(3, Math.min(8, Math.round((Number(d[1] ?? d[3]) / (/^m/.test((d[2] ?? d[4]).trim()) ? 0.3048 : 1)) * 2) / 2));
    else if (/\b(bigger|larger|deeper|wider)\s+balcon/.test(t)) b.deeper = 1;
    else if (/\b(smaller|shallower|narrower)\s+balcon/.test(t)) b.deeper = -1;
    else if (/\b(add|with|include|want|give|need|have)\b[^.;]{0,40}balcon/.test(t)) b.on = true;
    if (Object.keys(b).length) a.balcony = b;
  }

  const suites: NonNullable<ProjectAdjust['suites']> = {};
  if (/\b(no|remove|drop|without)\s+(the\s+)?(duplex\s+|penthouse\s+)?(suites?|penthouses?|duplex(es)?)\b/.test(t)) suites.perTower = 0;
  else if ((m = t.match(/\b(\d|one|two|three|four)\s+(?:duplex\s+|penthouse\s+)?(?:suites?|penthouses?|duplex(?:es)?)\b/))) suites.perTower = num(m[1]) >= 3 ? 4 : 2;
  else if (/\b(add|with)\s+(duplex\s+|penthouse\s+)?(suites?|penthouses?|duplex(es)?)\b/.test(t)) suites.perTower = 2;
  if ((m = t.match(/\b(?:suites?|penthouses?|duplex(?:es)?)[^.\d]{0,20}?(\d[\d,]{3,})\s*(?:sq\.? ?ft|sqft)/))) suites.carpet = num(m[1]);
  if ((m = t.match(/\b(\d)\s*bhk\s+(?:duplex\s+)?(?:suites?|penthouses?|duplex(?:es)?)\b/))) suites.bhk = Math.max(3, num(m[1]));
  if (Object.keys(suites).length) a.suites = suites;
  // Suites and shops are read; keep the flat rules below from seeing them.
  t = t.replace(/\b\d\s*bhk\s+(?:duplex\s+)?(?:suites?|penthouses?|duplex(?:es)?)\b/g, ' suites ');

  // Rooms inside the flats: "bigger master bedroom in 3BHK", "larger kitchens", "smaller living room in the suites".
  const rooms: NonNullable<ProjectAdjust['rooms']> = [];
  for (const mm of t.matchAll(/\b(bigger|larger|more spacious|spacious|smaller|compact)\s+(master bed ?rooms?|bed ?rooms?|living(?: rooms?)?|hall|kitchens?|dining(?: rooms?)?|bath ?rooms?|toilets?)(?:\s+in\s+(?:the\s+|all\s+)?(?:(\d)\s*bhks?|(suites?|penthouses?)))?/g)) {
    const word = mm[2].replace(/\s+/g, '');
    const room = /master/.test(word) ? 'master_bedroom' : /bed/.test(word) ? 'bedroom' : /living|hall/.test(word) ? 'living' : /kitchen/.test(word) ? 'kitchen' : /dining/.test(word) ? 'dining' : 'bathroom';
    rooms.push({ room, size: /smaller|compact/.test(mm[1]) ? 'small' : 'large', bhk: mm[3] ? Number(mm[3]) : mm[4] ? 9 : undefined });
    t = t.replace(mm[0], ' ');
  }
  if (rooms.length) a.rooms = rooms;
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
  if (a.suites && Object.keys(a.suites).length) {
    const s = { ...(next.suites ?? DEFAULT_SUITES) };
    if (a.suites.perTower !== undefined) s.perTower = a.suites.perTower <= 0 ? 0 : a.suites.perTower >= 3 ? 4 : 2;
    if (a.suites.carpet) s.carpet = a.suites.carpet;
    if (a.suites.bhk) s.bhk = a.suites.bhk;
    if (a.suites.perTower === undefined && !next.suites?.perTower) s.perTower = 2; // asking about suites means wanting some
    next.suites = s;
  }
  if (a.shops && Object.keys(a.shops).length) {
    const s = { ...(next.shops ?? DEFAULT_SHOPS) };
    if (a.shops.on !== undefined) s.on = a.shops.on;
    else s.on = true;
    if (a.shops.sharePct !== undefined) s.sharePct = a.shops.sharePct;
    if (a.shops.floors) s.floors = a.shops.floors;
    if (a.shops.anchor !== undefined) s.anchor = a.shops.anchor;
    if (a.shops.sizeFactor) {
      s.minShop = Math.round(Math.max(100, s.minShop * a.shops.sizeFactor));
      s.maxShop = Math.round(Math.max(s.minShop, s.maxShop * a.shops.sizeFactor));
    }
    next.shops = s;
  }
  if (a.balcony && Object.keys(a.balcony).length) {
    const now = next.balcony?.depth ?? DEFAULT_BALCONY.depth;
    if (a.balcony.over !== undefined) next.rules.balconyOver = a.balcony.over;
    if (a.balcony.on === false) delete next.balcony;
    // Keeping them out of the setback does not by itself ask for balconies; letting them over it does.
    else if (next.balcony || a.balcony.on || a.balcony.depth || a.balcony.deeper || a.balcony.over) next.balcony = { depth: Math.max(3, Math.min(8, a.balcony.depth ?? now + (a.balcony.deeper ?? 0))) };
  }
  if (a.rooms?.length) next.unitRooms = [...(next.unitRooms ?? []), ...a.rooms].slice(-12);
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
  if (a.suites && Object.keys(a.suites).length) {
    if (a.suites.perTower === 0) out.push('no duplex suites');
    else out.push(`${a.suites.perTower ?? 2} duplex suites per tower${a.suites.carpet ? ` of ${a.suites.carpet.toLocaleString('en-IN')} sq ft` : ''}${a.suites.bhk ? `, ${a.suites.bhk} bedrooms` : ''}`);
  }
  if (a.shops && Object.keys(a.shops).length) {
    if (a.shops.on === false) out.push('no shops');
    else {
      const bits = [a.shops.sharePct !== undefined && `${a.shops.sharePct}% commercial`, a.shops.floors && `shops on ${a.shops.floors} floor${a.shops.floors > 1 ? 's' : ''}`, a.shops.sizeFactor && (a.shops.sizeFactor > 1 ? 'bigger shops' : 'smaller shops'), a.shops.anchor !== undefined && (a.shops.anchor ? `anchor store of ${a.shops.anchor.toLocaleString('en-IN')} sq ft` : 'no anchor store')].filter(Boolean);
      out.push(bits.length ? (bits as string[]).join(', ') : 'add a shopping block');
    }
  }
  if (a.balcony && Object.keys(a.balcony).length)
    out.push(
      (a.balcony.on === false ? 'no balconies' : a.balcony.depth ? `balconies ${a.balcony.depth} ft deep` : a.balcony.deeper ? `${a.balcony.deeper > 0 ? 'deeper' : 'shallower'} balconies` : 'balconies') +
        (a.balcony.over === undefined || a.balcony.on === false ? '' : a.balcony.over ? (a.balcony.over < BALCONY_OVER ? ` up to ${a.balcony.over} m over the setback` : ' allowed over the setback') : ' kept out of the setback'),
    );
  const ROOM = { master_bedroom: 'master bedroom', bedroom: 'bedrooms', living: 'living room', kitchen: 'kitchen', dining: 'dining', bathroom: 'bathrooms' } as const;
  for (const r of a.rooms ?? []) out.push(`${r.size === 'large' ? 'bigger' : r.size === 'small' ? 'smaller' : 'normal'} ${ROOM[r.room]}${r.bhk === 9 ? ' in the suites' : r.bhk !== undefined ? ` in ${r.bhk}BHK` : ''}`);
  return out;
}

export function isEmptyAdjust(a: ProjectAdjust) {
  return describeAdjust(a).length === 0;
}
