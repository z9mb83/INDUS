import { z } from 'zod';
import { CUISINES, CUISINE_LABEL, Cuisine, type VenueBrief } from './types';

/**
 * Plain-language edits to a venue (docs/phase-3-hospitality-plan.md, 3a.5): "add 20 seats",
 * "add a bar", "no parking", "make it veg only", "move the tandoor to the open kitchen".
 *
 * A request becomes a VenueAdjust: every field optional, and only what the request asks for. The
 * rules below read the common requests without any model; a model's reading (if one is reachable)
 * passes through `keepVenueAsked`, the same guard as the builder's, so it cannot change what the
 * request did not mention.
 */

const MixKey = z.enum(['two', 'four', 'six', 'booth', 'bar', 'high', 'communal']);
type MixKey = z.infer<typeof MixKey>;

export const VenueAdjust = z.object({
  seats: z.number().int().min(0).max(2000).optional(), // set exactly
  addSeats: z.number().int().min(-2000).max(2000).optional(), // more or fewer than now
  seatsMax: z.boolean().optional(), // as many as fit
  alcohol: z.boolean().optional(),
  food: z.enum(['veg', 'nonveg', 'both']).optional(),
  jain: z.boolean().optional(),
  separateVegNonveg: z.boolean().optional(),
  cuisines: z.object({ add: z.array(Cuisine).optional(), remove: z.array(Cuisine).optional() }).optional(),
  service: z.enum(['table', 'counter', 'self', 'buffet', 'delivery']).optional(),
  openKitchen: z.boolean().optional(),
  tandoor: z.boolean().optional(),
  bakery: z.boolean().optional(),
  pizzaOven: z.boolean().optional(),
  coldStore: z.enum(['walk_in', 'reach_in']).optional(),
  dishwash: z.enum(['machine', 'manual']).optional(),
  gas: z.enum(['lpg', 'piped']).optional(),
  delivery: z.boolean().optional(),
  menu: z.enum(['small', 'medium', 'large']).optional(),
  keepMenu: z.boolean().optional(), // do not shrink it to fit more seats
  staff: z.number().int().min(1).max(200).optional(),
  parking: z
    .object({ on: z.boolean(), cars: z.number().int().min(0).max(500), twoWheelers: z.number().int().min(0).max(1000), where: z.enum(['front', 'side', 'back', 'basement']), valet: z.boolean() })
    .partial()
    .optional(),
  privateDining: z.object({ on: z.boolean(), seats: z.number().int().min(0).max(80) }).partial().optional(),
  outdoor: z.object({ on: z.boolean(), seats: z.number().int().min(0).max(400) }).partial().optional(),
  waiting: z.boolean().optional(),
  mix: z.object({ more: z.array(MixKey).optional(), none: z.array(MixKey).optional() }).optional(),
  floors: z.enum(['G', 'G+M', 'G+1']).optional(),
  lift: z.boolean().optional(),
  fireStairs: z.boolean().optional(),
  size: z.object({ width: z.number().min(8).max(600), depth: z.number().min(8).max(600) }).optional(),
  fitout: z.enum(['economy', 'standard', 'premium']).optional(),
  avgBill: z.number().min(0).max(100000).optional(),
  rentPerMonth: z.number().min(0).optional(),
  budget: z.number().min(0).optional(),
  vastu: z.enum(['off', 'soft', 'strict']).optional(),
});
export type VenueAdjust = z.infer<typeof VenueAdjust>;

/** What each field is about: a model's field survives only if the request mentions its topic. */
const TOPICS: Record<keyof VenueAdjust, RegExp> = {
  seats: /seat|cover|guest|people|pax/i,
  addSeats: /seat|cover|guest|people|pax/i,
  seatsMax: /seat|as many|fit/i,
  alcohol: /\bbar\b|alcohol|liquor|drinks?|beer|wine|cocktail|\bdry\b/i,
  food: /\bveg|vegetarian|non-?veg|meat|chicken|mutton|egg/i,
  jain: /jain/i,
  separateVegNonveg: /separate|apart|own (kitchen|line)/i,
  cuisines: new RegExp(`${CUISINES.map((c) => CUISINE_LABEL[c].split(' ')[0]).join('|')}|dosa|idli|noodle|momo|kebab|cake|coffee|shake|cuisine|menu`, 'i'),
  // The service style itself, not any counter: "a dosa counter" says nothing about how guests order.
  service: /counter service|order(?:ing)? at (?:the|a) counter|self[- ]service|buffet|table service|waiters?|delivery[- ]only|service style/i,
  openKitchen: /open kitchen|live kitchen|closed kitchen|show kitchen/i,
  tandoor: /tandoor/i,
  bakery: /bakery|bake|oven/i,
  pizzaOven: /pizza/i,
  coldStore: /walk-?in|cold room|cold stor|reach-?in|fridge/i,
  dishwash: /dish|wash/i,
  gas: /gas|lpg|png|cylinder/i,
  delivery: /deliver|swiggy|zomato|takeaway|take-away|aggregator|rider/i,
  menu: /menu/i,
  keepMenu: /menu/i,
  staff: /staff|cooks?|team|people a shift|workers?/i,
  parking: /park|cars?\b|bikes?|two-?wheelers?|scooters?|valet/i,
  privateDining: /private (dining|room)|pdr/i,
  outdoor: /outdoor|outside|terrace|garden|al fresco|patio/i,
  waiting: /waiting|lounge|queue/i,
  mix: /booth|two-?seat|2-?seat|four-?seat|4-?seat|six-?seat|6-?seat|stool|high table|communal|bar seat/i,
  floors: /floor|mezzanine|upstairs|storey|story|level|g\s*\+/i,
  lift: /lift|elevator/i,
  fireStairs: /stair|fire (?:exit|escape)/i,
  size: /\d\s*(x|×|by)\s*\d|size|sq\.? ?ft|feet|wide|deep/i,
  fitout: /fit-?out|economy|budget fit|premium|luxury|standard|finish/i,
  avgBill: /bill|per head|a head|ticket|spend|price/i,
  rentPerMonth: /rent|lease/i,
  budget: /budget|spend|invest|capex/i,
  vastu: /vastu/i,
};

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50 };
const num = (s: string) => WORDS[s.toLowerCase()] ?? Number(s.replace(/,/g, ''));
const N = `(\\d[\\d,]*|${Object.keys(WORDS).join('|')})`;

/** Is this number written in the request? */
const says = (text: string, n: number) => new RegExp(`\\b${n}\\b`).test(text.replace(/,/g, '')) || Object.entries(WORDS).some(([w, v]) => v === n && new RegExp(`\\b${w}\\b`, 'i').test(text));

/** Keep only the parts of a model's reading that the request talks about, with any counts written in it. */
export function keepVenueAsked(adj: VenueAdjust, text: string): VenueAdjust {
  const out: VenueAdjust = {};
  for (const [k, v] of Object.entries(adj) as [keyof VenueAdjust, unknown][]) {
    if (v === undefined || v === null || !TOPICS[k]?.test(text)) continue;
    if ((k === 'seats' || k === 'staff' || k === 'avgBill') && !says(text, v as number)) continue;
    if (k === 'addSeats' && !says(text, Math.abs(v as number)) && !/\b(more|fewer|less)\b/i.test(text)) continue;
    if (k === 'cuisines') {
      // Each cuisine stays only if the request names it ("dosa" is South Indian; nothing there says bakery).
      const c = v as NonNullable<VenueAdjust['cuisines']>;
      const named = (x: Cuisine) => CUISINE_WORDS[x].test(text.toLowerCase());
      const add = (c.add ?? []).filter(named);
      const remove = (c.remove ?? []).filter(named);
      if (add.length || remove.length) out.cuisines = { ...(add.length ? { add } : {}), ...(remove.length ? { remove } : {}) };
      continue;
    }
    if (k === 'parking') {
      const p = { ...(v as NonNullable<VenueAdjust['parking']>) };
      if (p.cars !== undefined && !says(text, p.cars)) delete p.cars;
      if (p.twoWheelers !== undefined && !says(text, p.twoWheelers)) delete p.twoWheelers;
      if (!Object.keys(p).length) continue;
      out.parking = p;
      continue;
    }
    (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

const NEG = String.raw`(?:no|without|remove|drop|skip|don'?t want|get rid of|lose|cut)`;
const POS = String.raw`(?:add|with|include|want|need|put in|give (?:it|me|us)|have|serve|make room for)`;

/** Words for each cuisine, for "add chinese" or "no pizza". */
const CUISINE_WORDS: Record<Cuisine, RegExp> = {
  north_indian: /north indian|punjabi|mughlai/,
  south_indian: /south indian|dosa|idli/,
  chinese: /chinese|indo-chinese|noodles?|momos?/,
  continental: /continental|western|pasta/,
  pizza: /pizzas?/,
  bakery: /bakery|cakes?|breads?|pastr(y|ies)/,
  cafe: /\bcaf[eé]\b|coffee/,
  biryani: /biryani/,
  tandoor: /tandoor(i)?\b(?! oven)/,
  sweets: /sweets|mithai|desserts?/,
  juice: /juices?|shakes?|smoothies?/,
};

/** Rule-based reading of common change requests; works with no model. */
export function heuristicVenueAdjust(text: string): VenueAdjust {
  let t = ` ${text.toLowerCase().replace(/[’']/g, "'")} `;
  const a: VenueAdjust = {};
  let m: RegExpMatchArray | null;

  // Size first ("40 x 60 ft"), and taken out so its numbers are not read as seats.
  if ((m = t.match(/(\d{2,3})\s*(?:ft|feet|')?\s*(?:x|×|by)\s*(\d{2,3})\s*(ft|feet|'|m|metres|meters)?/))) {
    const f = m[3] && /^m/.test(m[3]) ? 3.281 : 1;
    a.size = { width: Math.round(num(m[1]) * f), depth: Math.round(num(m[2]) * f) };
    t = t.replace(m[0], ' ');
  }

  // Outdoor and private dining seats, taken out before the main seat count.
  if (new RegExp(`${NEG}\\s+(?:the\\s+)?(?:outdoor|outside|terrace|garden)(?: seating| seats| area)?`).test(t)) a.outdoor = { on: false };
  else if ((m = t.match(new RegExp(`${N}\\s+(?:outdoor|outside|terrace|garden)\\s+seats?|(?:outdoor|outside|terrace|garden)\\s+(?:seating|seats?|area)\\s+(?:for\\s+)?${N}`)))) {
    a.outdoor = { on: true, seats: num(m[1] ?? m[2]) };
    t = t.replace(m[0], ' outdoor ');
  } else if (/\b(?:outdoor|outside|terrace|garden|al fresco|patio)\s+(?:seating|seats|dining|tables)\b/.test(t)) a.outdoor = { on: true };
  if (new RegExp(`${NEG}\\s+(?:the\\s+|a\\s+)?private (?:dining|room)`).test(t)) a.privateDining = { on: false };
  else if ((m = t.match(new RegExp(`private (?:dining|room)(?: room)?\\s+(?:for\\s+)?${N}|${N}[- ]seat(?:er)? private (?:dining|room)`)))) {
    a.privateDining = { on: true, seats: num(m[1] ?? m[2]) };
    t = t.replace(m[0], ' private dining ');
  } else if (/private (dining|room)|\bpdr\b/.test(t)) a.privateDining = { on: true };

  // Parking counts, taken out too.
  const park: NonNullable<VenueAdjust['parking']> = {};
  if ((m = t.match(new RegExp(`${N}\\s+(?:car(?:s| spaces?| bays?| parking)?)\\b`))) && !/seat/.test(m[0])) {
    park.cars = num(m[1]);
    t = t.replace(m[0], ' cars ');
  }
  if ((m = t.match(new RegExp(`${N}\\s+(?:two-?wheelers?|bikes?|scooters?|2-?wheelers?)`)))) {
    park.twoWheelers = num(m[1]);
    t = t.replace(m[0], ' bikes ');
  }
  if (new RegExp(`${NEG}\\s+(?:the\\s+)?(?:car\\s+)?parking|parking\\s*:?\\s*no\\b`).test(t)) park.on = false;
  else if (new RegExp(`${POS}\\s+(?:some\\s+)?parking|parking\\s+(?:at|on|in)\\s+the`).test(t) || park.cars !== undefined || park.twoWheelers !== undefined) park.on = true;
  if (/basement parking|parking in (?:the )?basement/.test(t)) ((park.where = 'basement'), (park.on = true));
  else if (/parking (?:at|to|in) the (?:back|rear)|(?:back|rear) parking/.test(t)) ((park.where = 'back'), (park.on = true));
  else if (/parking (?:on|at|along) the side|side parking/.test(t)) ((park.where = 'side'), (park.on = true));
  else if (/parking (?:at|in) (?:the )?front|front parking/.test(t)) ((park.where = 'front'), (park.on = true));
  if (new RegExp(`${NEG}\\s+(?:the\\s+)?valet`).test(t)) park.valet = false;
  else if (/\bvalet\b/.test(t)) park.valet = true;
  if (Object.keys(park).length) a.parking = park;

  // Seats.
  if (/as many (?:seats |covers |people |guests )?as (?:will |can |)?fit|max(?:imum)? seats/.test(t)) a.seatsMax = true;
  else if ((m = t.match(new RegExp(`\\b(?:add|another|plus|\\+)\\s*${N}\\s+(?:more\\s+)?(?:seats?|covers?|pax|people|guests)|\\b${N}\\s+more\\s+(?:seats?|covers?|pax|people|guests)`)))) a.addSeats = num(m[1] ?? m[2]);
  else if ((m = t.match(new RegExp(`\\b(?:remove|drop|cut|lose|minus|-)\\s*${N}\\s+(?:seats?|covers?)|\\b${N}\\s+(?:fewer|less)\\s+(?:seats?|covers?)`)))) a.addSeats = -num(m[1] ?? m[2]);
  else if ((m = t.match(new RegExp(`\\b${N}\\s*(?:seats?|seater|covers?|pax)\\b|\\bseat(?:s|ing)?\\s+(?:for\\s+)?${N}\\b|\\bfor\\s+${N}\\s+(?:people|guests)`)))) a.seats = num(m[1] ?? m[2] ?? m[3]);
  else if (/\bmore seats\b|\bmore covers\b/.test(t)) a.addSeats = 20;
  else if (/\b(?:fewer|less) seats\b/.test(t)) a.addSeats = -20;

  // Alcohol and the bar.
  if (new RegExp(`${NEG}\\s+(?:the\\s+|a\\s+)?(?:bar|alcohol|liquor|drinks)\\b|\\b(?:dry|alcohol-free|no alcohol)\\b`).test(t)) a.alcohol = false;
  else if (new RegExp(`${POS}\\s+(?:a\\s+|the\\s+)?(?:bar|alcohol|liquor|beer|wine|cocktails?)\\b|\\blicensed\\b|\\bbar counter\\b`).test(t)) a.alcohol = true;

  // Food.
  if (/\b(?:veg(?:etarian)? only|only veg(?:etarian)?|pure veg(?:etarian)?|all veg(?:etarian)?|no (?:non-?veg|meat|chicken|eggs?))\b|make it veg(?:etarian)?\b/.test(t)) a.food = 'veg';
  else if (/\bnon-?veg(?:etarian)? only\b|only non-?veg/.test(t)) a.food = 'nonveg';
  else if (/\b(?:add|with|serve|include) (?:non-?veg|meat|chicken)\b|\bveg and non-?veg\b|\bboth veg\b/.test(t)) a.food = 'both';
  if (/\bno jain\b|\bwithout jain\b/.test(t)) a.jain = false;
  else if (/\bjain\b/.test(t)) a.jain = true;
  if (/separate (?:veg(?:etarian)? and non-?veg|non-?veg and veg)|(?:veg|non-?veg)[^.]{0,20}(?:separate|apart|own)/.test(t)) ((a.separateVegNonveg = true), (a.food ??= 'both'));
  else if (/(?:one|single|shared|common) kitchen for (?:veg|both)|no separate/.test(t)) a.separateVegNonveg = false;

  // Cuisines.
  const add: Cuisine[] = [];
  const remove: Cuisine[] = [];
  for (const c of CUISINES) {
    const w = CUISINE_WORDS[c].source;
    if (new RegExp(`${NEG}\\s+(?:the\\s+)?(?:${w})`).test(t)) remove.push(c);
    else if (new RegExp(`(?:${POS}|also|serve|and)\\s+(?:a\\s+|some\\s+)?(?:${w})(?:\\s+(?:menu|section|counter|food|dishes|station))?`).test(t) && c !== 'tandoor') add.push(c);
  }
  if (add.length || remove.length) a.cuisines = { ...(add.length ? { add } : {}), ...(remove.length ? { remove } : {}) };

  // Service.
  if (/\bdelivery[- ]only\b|only delivery|cloud kitchen/.test(t)) a.service = 'delivery';
  else if (/\btable service\b|waiter service|serve at (?:the )?table/.test(t)) a.service = 'table';
  else if (/\bcounter service\b|order at (?:the )?counter|\bqsr\b/.test(t)) a.service = 'counter';
  else if (/\bself[- ]service\b/.test(t)) a.service = 'self';
  else if (/\bbuffet\b/.test(t)) a.service = 'buffet';

  // Kitchen.
  if (/\b(?:no|closed|not an?) (?:open|live) kitchen\b|\bclosed kitchen\b/.test(t)) a.openKitchen = false;
  else if (/\b(?:open|live|show) kitchen\b/.test(t)) a.openKitchen = true;
  // "Move the tandoor to the open kitchen": a tandoor, in the open kitchen.
  if (new RegExp(`${NEG}\\s+(?:the\\s+|a\\s+)?tandoor`).test(t)) a.tandoor = false;
  else if (/\btandoor/.test(t)) a.tandoor = true;
  if (new RegExp(`${NEG}\\s+(?:the\\s+|a\\s+)?pizza(?: oven)?`).test(t)) a.pizzaOven = false;
  else if (/pizza oven|wood[- ]fired|\bpizza/.test(t) && !remove.includes('pizza')) a.pizzaOven = true;
  if (new RegExp(`${NEG}\\s+(?:the\\s+|an?\\s+)?(?:in-?house\\s+)?bakery`).test(t)) a.bakery = false;
  else if (/\b(?:in-?house )?bakery\b|bake (?:our|in-?house)/.test(t) && !remove.includes('bakery')) a.bakery = true;
  if (/\bno walk-?in\b|reach-?in (?:fridges? )?only|only reach-?in|just fridges/.test(t)) a.coldStore = 'reach_in';
  else if (/\bwalk-?in\b|cold room/.test(t)) a.coldStore = 'walk_in';
  if (/\bno dishwasher\b|(?:wash|dishes) by hand|manual (?:dish)?wash/.test(t)) a.dishwash = 'manual';
  else if (/\bdish ?washer\b|dishwashing machine|machine wash/.test(t)) a.dishwash = 'machine';
  if (/\bpiped gas\b|\bpng\b|gas pipeline/.test(t)) a.gas = 'piped';
  else if (/\blpg\b|cylinder/.test(t)) a.gas = 'lpg';
  if (new RegExp(`${NEG}\\s+(?:the\\s+)?(?:home\\s+)?deliver(?:y|ies)|${NEG}\\s+(?:swiggy|zomato|aggregators?)|dine-?in only`).test(t)) a.delivery = false;
  else if (new RegExp(`${POS}\\s+(?:home\\s+)?deliver(?:y|ies)|swiggy|zomato|takeaway|take-away`).test(t) && a.service !== 'delivery') a.delivery = true;
  if (/\b(?:bigger|larger|big|large|longer|wider) menu\b/.test(t)) a.menu = 'large';
  else if (/\b(?:smaller|small|short|shorter|limited|compact) menu\b/.test(t)) a.menu = 'small';
  else if (/\bmedium menu\b/.test(t)) a.menu = 'medium';
  if (/\b(?:let|allow) (?:the|my|our) menu (?:to )?(?:shrink|be (?:smaller|shorter)|get smaller)\b/.test(t)) ((a.keepMenu = false), delete a.menu);
  else if (/\b(?:keep|don'?t (?:shrink|cut|reduce)|do not (?:shrink|cut|reduce)) (?:(?:my|the|our|a) )?(?:(?:full|whole|large|big|medium) )?menu\b(?! (?:small|short|limited|compact))/.test(t)) a.keepMenu = true;
  if ((m = t.match(new RegExp(`\\b${N}\\s+(?:staff|cooks|people a shift|workers|team members)`)))) a.staff = num(m[1]);
  if (new RegExp(`${NEG}\\s+(?:the\\s+|a\\s+)?waiting(?: area)?`).test(t)) a.waiting = false;
  else if (/\bwaiting (?:area|lounge)\b|\blounge\b/.test(t)) a.waiting = true;

  // Seating mix.
  const MIXW: [MixKey, RegExp][] = [
    ['booth', /booths?|banquettes?/],
    ['two', /two[- ]?seat(?:er)?s?|2[- ]?seat(?:er)?s?|tables? for two/],
    ['four', /four[- ]?seat(?:er)?s?|4[- ]?seat(?:er)?s?|tables? for four/],
    ['six', /six[- ]?seat(?:er)?s?|6[- ]?seat(?:er)?s?|tables? for six|family tables?/],
    ['communal', /communal tables?|long tables?/],
    ['high', /high tables?|high-tops?|poseur tables?/],
    ['bar', /bar stools?|bar seats?|window ledges?|counter seats?/],
  ];
  const more: MixKey[] = [];
  const none: MixKey[] = [];
  for (const [k, re] of MIXW) {
    if (new RegExp(`${NEG}\\s+(?:the\\s+)?(?:${re.source})`).test(t)) none.push(k);
    else if (new RegExp(`(?:more|add|${POS}|extra|some)\\s+(?:a\\s+few\\s+|a\\s+)?(?:${re.source})`).test(t)) more.push(k);
  }
  if (more.length || none.length) a.mix = { ...(more.length ? { more } : {}), ...(none.length ? { none } : {}) };

  // Floors.
  if (/\bmezzanine\b/.test(t) && !new RegExp(`${NEG}\\s+(?:the\\s+|a\\s+)?mezzanine`).test(t)) a.floors = 'G+M';
  else if (/\bg\s*\+\s*1\b|first floor|\bupstairs\b|two (?:floors|storeys|levels)|second floor|another floor|upper floor/.test(t) && !new RegExp(`${NEG}\\s+(?:the\\s+)?(?:first floor|upstairs|upper floor)`).test(t)) a.floors = 'G+1';
  else if (/ground floor only|only the ground floor|single (?:floor|storey|level)|one floor|no (?:mezzanine|upper floor|first floor|upstairs)/.test(t)) a.floors = 'G';
  if (new RegExp(`${NEG}\\s+(?:the\\s+|a\\s+)?(?:lift|elevator)`).test(t)) a.lift = false;
  else if (/\b(?:lift|elevator)\b/.test(t)) a.lift = true;
  if (/\b(?:only one|one|single) stair/.test(t) || new RegExp(`${NEG}\\s+(?:the\\s+|a\\s+)?(?:second|2nd|fire|extra|emergency) (?:stair|exit|escape)`).test(t)) a.fireStairs = false;
  else if (/\b(?:second|2nd|two|2|fire|extra|another|emergency|escape) stair|\bfire (?:exit|escape)|\bemergency exit/.test(t)) a.fireStairs = true;

  // Money and rules.
  if (/\b(?:premium|luxury|high-end|upscale)\b/.test(t)) a.fitout = 'premium';
  else if (/\b(?:economy|cheap|cheaper|low-cost|budget) (?:fit-?out|finish|interiors?)\b|\beconomy\b/.test(t)) a.fitout = 'economy';
  else if (/\bstandard (?:fit-?out|finish)\b/.test(t)) a.fitout = 'standard';
  const rupees = (s: string, unit?: string) => num(s) * (unit && /lakh|lac|\bl\b/.test(unit) ? 100000 : unit && /cr/.test(unit) ? 10000000 : unit && /k\b|thousand/.test(unit) ? 1000 : 1);
  const AMT = String.raw`(?:₹|rs\.?|inr)?\s*(\d[\d,.]*)\s*(lakhs?|lacs?|crores?|cr|k\b|thousand)?`;
  if ((m = t.match(new RegExp(`(?:bill|spend|ticket)(?: size)?(?: per head| a head)?\\s*(?:of|is|at|to|=)?\\s*${AMT}|${AMT}\\s*(?:per|a)\\s*(?:head|person|cover)`)))) a.avgBill = Math.round(rupees(m[1] ?? m[3], m[2] ?? m[4]));
  if ((m = t.match(new RegExp(`rent\\s*(?:of|is|at)?\\s*${AMT}`)))) a.rentPerMonth = Math.round(rupees(m[1], m[2]));
  if ((m = t.match(new RegExp(`budget\\s*(?:of|is|at)?\\s*${AMT}`)))) a.budget = Math.round(rupees(m[1], m[2]));
  if (/\bstrict vastu\b|vastu strict/.test(t)) a.vastu = 'strict';
  else if (/\bno vastu\b|vastu off|ignore vastu/.test(t)) a.vastu = 'off';
  else if (/\bvastu\b/.test(t)) a.vastu = 'soft';
  return a;
}

/** Apply a change. `seatsNow` is the seat count of the current plan, for "add 20 seats". */
export function applyVenueAdjust(b: VenueBrief, a: VenueAdjust, seatsNow?: number): VenueBrief {
  const n = structuredClone(b);
  if (a.seatsMax) n.seating.seats = null;
  if (a.seats !== undefined) n.seating.seats = a.seats;
  if (a.addSeats) n.seating.seats = Math.max(0, (seatsNow ?? b.seating.seats ?? 0) + a.addSeats);
  if (a.alcohol !== undefined) {
    n.concept.alcohol = a.alcohol;
    // Bar stools come with a bar, and go with it.
    if (a.alcohol && !n.seating.mix.bar) n.seating.mix.bar = 10;
  }
  if (a.food) n.concept.food = a.food;
  if (a.food === 'veg') n.concept.separateVegNonveg = false;
  if (a.jain !== undefined) n.concept.jain = a.jain;
  if (a.separateVegNonveg !== undefined) n.concept.separateVegNonveg = a.separateVegNonveg;
  if (a.cuisines) {
    const set = new Set(n.concept.cuisines);
    for (const c of a.cuisines.add ?? []) set.add(c);
    for (const c of a.cuisines.remove ?? []) set.delete(c);
    if (set.size) n.concept.cuisines = CUISINES.filter((c) => set.has(c));
    // The menu's special equipment follows the cuisines, unless the request says otherwise.
    if (a.cuisines.add?.includes('pizza') && a.pizzaOven === undefined) n.kitchen.pizzaOven = true;
    if (a.cuisines.remove?.includes('pizza') && a.pizzaOven === undefined) n.kitchen.pizzaOven = false;
    if (a.cuisines.add?.includes('bakery') && a.bakery === undefined) n.kitchen.bakery = true;
    if (a.cuisines.remove?.includes('bakery') && a.bakery === undefined) n.kitchen.bakery = false;
  }
  if (a.service) n.concept.service = a.service;
  if (a.openKitchen !== undefined) n.concept.openKitchen = a.openKitchen;
  if (a.tandoor !== undefined) n.kitchen.tandoor = a.tandoor;
  if (a.bakery !== undefined) n.kitchen.bakery = a.bakery;
  if (a.pizzaOven !== undefined) n.kitchen.pizzaOven = a.pizzaOven;
  if (a.coldStore) n.kitchen.coldStore = a.coldStore;
  if (a.dishwash) n.kitchen.dishwash = a.dishwash;
  if (a.gas) n.kitchen.gas = a.gas;
  if (a.delivery !== undefined) n.kitchen.delivery = a.delivery;
  if (a.menu) n.kitchen.menu = a.menu;
  // Asking for the menu the brief already has means the plan had shrunk it: keep it this time.
  if (a.menu === b.kitchen.menu) n.kitchen.keepMenu = true;
  if (a.keepMenu !== undefined) n.kitchen.keepMenu = a.keepMenu;
  if (a.staff) n.kitchen.staffPerShift = a.staff;
  if (a.parking) {
    const p = n.guests.parking;
    if (a.parking.on !== undefined) p.on = a.parking.on;
    if (a.parking.cars !== undefined) p.cars = a.parking.cars;
    if (a.parking.twoWheelers !== undefined) p.twoWheelers = a.parking.twoWheelers;
    if (a.parking.where) p.where = a.parking.where;
    if (a.parking.valet !== undefined) p.valet = a.parking.valet;
    // A rented space uses the building's parking; asking for parking means a plot.
  }
  if (a.privateDining) {
    if (a.privateDining.on !== undefined) n.seating.privateDining.on = a.privateDining.on;
    if (a.privateDining.seats !== undefined) ((n.seating.privateDining.seats = a.privateDining.seats), (n.seating.privateDining.on = a.privateDining.seats > 0));
    if (n.seating.privateDining.on && !n.seating.privateDining.seats) n.seating.privateDining.seats = 12;
  }
  if (a.outdoor) {
    if (a.outdoor.on !== undefined) n.seating.outdoor.on = a.outdoor.on;
    if (a.outdoor.seats !== undefined) ((n.seating.outdoor.seats = a.outdoor.seats), (n.seating.outdoor.on = a.outdoor.seats > 0));
    if (n.seating.outdoor.on && !n.seating.outdoor.seats) n.seating.outdoor.seats = 16;
  }
  if (a.waiting !== undefined) n.seating.waiting = a.waiting;
  if (a.mix) {
    const mix = n.seating.mix;
    for (const k of a.mix.none ?? []) mix[k] = 0;
    for (const k of a.mix.more ?? []) mix[k] = Math.max(15, Math.round(mix[k] * 1.6));
  }
  if (a.floors) {
    n.site.floors = a.floors;
    if (a.floors === 'G+M') n.site.ceilingFt = Math.max(n.site.ceilingFt, 14);
  }
  if (a.lift !== undefined) n.site.lift = a.lift;
  if (a.fireStairs !== undefined) n.site.fireStairs = a.fireStairs;
  if (a.size) ((n.site.width = a.size.width), (n.site.depth = a.size.depth));
  if (a.fitout) n.money.fitout = a.fitout;
  if (a.avgBill !== undefined) n.money.avgBill = a.avgBill;
  if (a.rentPerMonth !== undefined) n.money.rentPerMonth = a.rentPerMonth;
  if (a.budget !== undefined) n.money.budget = a.budget;
  if (a.vastu) n.rules.vastu = a.vastu;
  return VenueBriefSafe(n, b);
}

/** Keep the brief valid: a change that breaks it is dropped. */
function VenueBriefSafe(next: VenueBrief, prev: VenueBrief): VenueBrief {
  if (next.site.width < 8 || next.site.depth < 8 || !next.concept.cuisines.length) return prev;
  return next;
}

const lakh = (n: number) => (n >= 100000 ? `${Math.round(n / 10000) / 10} lakh` : n.toLocaleString('en-IN'));
const MIX_LABEL: Record<MixKey, string> = { two: '2-seaters', four: '4-seaters', six: '6-seaters', booth: 'booths', bar: 'bar stools', high: 'high tables', communal: 'communal tables' };

/** The change in plain words, one phrase per part. */
export function describeVenueAdjust(a: VenueAdjust): string[] {
  const out: string[] = [];
  const yn = (v: boolean | undefined, yes: string, no: string) => v !== undefined && out.push(v ? yes : no);
  if (a.seatsMax) out.push('as many seats as fit');
  if (a.seats !== undefined) out.push(`${a.seats} seats`);
  if (a.addSeats) out.push(a.addSeats > 0 ? `${a.addSeats} more seats` : `${-a.addSeats} fewer seats`);
  yn(a.alcohol, 'a bar, serving alcohol', 'no bar or alcohol');
  if (a.food) out.push(a.food === 'veg' ? 'veg only' : a.food === 'nonveg' ? 'non-veg only' : 'veg and non-veg');
  yn(a.jain, 'a Jain menu', 'no Jain menu');
  yn(a.separateVegNonveg, 'separate veg and non-veg kitchens', 'one shared kitchen');
  for (const c of a.cuisines?.add ?? []) out.push(`add ${CUISINE_LABEL[c]}`);
  for (const c of a.cuisines?.remove ?? []) out.push(`no ${CUISINE_LABEL[c]}`);
  if (a.service) out.push({ table: 'table service', counter: 'order at the counter', self: 'self-service', buffet: 'buffet', delivery: 'delivery only' }[a.service]);
  yn(a.openKitchen, 'an open kitchen facing the guests', 'a closed kitchen');
  yn(a.tandoor, 'a tandoor', 'no tandoor');
  yn(a.bakery, 'an in-house bakery', 'no bakery');
  yn(a.pizzaOven, 'a pizza oven', 'no pizza oven');
  if (a.coldStore) out.push(a.coldStore === 'walk_in' ? 'a walk-in cold room' : 'reach-in fridges only');
  if (a.dishwash) out.push(a.dishwash === 'machine' ? 'a dishwashing machine' : 'dishes washed by hand');
  if (a.gas) out.push(a.gas === 'piped' ? 'piped gas' : 'LPG cylinders');
  yn(a.delivery, 'delivery orders', 'no delivery');
  if (a.menu) out.push(`a ${a.menu} menu`);
  yn(a.keepMenu, 'the menu kept at its full size', 'a smaller menu if that fits more seats');
  if (a.staff) out.push(`${a.staff} staff a shift`);
  if (a.parking) {
    const p = a.parking;
    if (p.on === false) out.push('no parking');
    else {
      const bits = [p.cars !== undefined && `${p.cars} cars`, p.twoWheelers !== undefined && `${p.twoWheelers} two-wheelers`, p.where && (p.where === 'basement' ? 'in a basement' : `at the ${p.where}`), p.valet !== undefined && (p.valet ? 'with valet' : 'no valet')].filter(Boolean);
      out.push(`parking${bits.length ? `: ${bits.join(', ')}` : ''}`);
    }
  }
  if (a.privateDining) out.push(a.privateDining.on === false ? 'no private dining room' : `a private dining room${a.privateDining.seats ? ` for ${a.privateDining.seats}` : ''}`);
  if (a.outdoor) out.push(a.outdoor.on === false ? 'no outdoor seating' : `outdoor seating${a.outdoor.seats ? ` for ${a.outdoor.seats}` : ''}`);
  yn(a.waiting, 'a waiting area', 'no waiting area');
  for (const k of a.mix?.more ?? []) out.push(`more ${MIX_LABEL[k]}`);
  for (const k of a.mix?.none ?? []) out.push(`no ${MIX_LABEL[k]}`);
  if (a.floors) out.push(a.floors === 'G' ? 'ground floor only' : a.floors === 'G+M' ? 'a mezzanine' : 'a first floor');
  yn(a.lift, 'a lift', 'no lift');
  yn(a.fireStairs, 'a second stair as a fire exit', 'one stair');
  if (a.size) out.push(`${a.size.width} × ${a.size.depth} ft`);
  if (a.fitout) out.push(`${a.fitout} fit-out`);
  if (a.avgBill !== undefined) out.push(`₹${a.avgBill.toLocaleString('en-IN')} a head`);
  if (a.rentPerMonth !== undefined) out.push(`rent ₹${lakh(a.rentPerMonth)} a month`);
  if (a.budget !== undefined) out.push(`budget ₹${lakh(a.budget)}`);
  if (a.vastu) out.push(`vastu ${a.vastu}`);
  return out;
}

export const isEmptyVenueAdjust = (a: VenueAdjust) => describeVenueAdjust(a).length === 0;

/**
 * The brief reader: the setup's answers, with the free-text notes read as changes on top. The stored
 * brief keeps the notes as written, so reading them again gives the same plan.
 */
export function readBrief(b: VenueBrief): { brief: VenueBrief; changes: string[] } {
  if (!b.notes.trim()) return { brief: b, changes: [] };
  const adj = heuristicVenueAdjust(b.notes);
  return { brief: applyVenueAdjust(b, adj), changes: describeVenueAdjust(adj) };
}
