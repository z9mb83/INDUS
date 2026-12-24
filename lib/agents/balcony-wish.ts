import type { BalconyWish, RoomType, Side } from '../schema';
import { OPPOSITE } from '../solver/rules';

/**
 * Reads balcony requests with rules, so they work with no model at all, and cuts them out of the text so
 * nothing else mistakes "a balcony off the master bedroom, on the north" for a room or a direction.
 */

export const DEFAULT_DEPTH = 4; // ft
type Where = 'front' | 'rear' | 'north' | 'south' | 'east' | 'west';
export interface BalconyRead {
  on?: boolean;
  depth?: number; // ft
  deeper?: number; // ft more, or less
  rooms?: RoomType[];
  count?: number;
  every?: boolean;
  one?: boolean; // "balcony" with no number: one, unless the plan already has some
  more?: boolean; // "add", "another": on top of those there are
  where?: Where[];
}

const NUM: Record<string, number> = { a: 1, an: 1, one: 1, single: 1, two: 2, both: 2, three: 3, four: 4, five: 5, six: 6 };
const ROOMS: [RegExp, RoomType][] = [
  [/^(?:the )?master(?: bed ?room| bed| suite)?s?\b/, 'master_bedroom'],
  [/^(?:the )?(?:living|drawing|family|sitting)(?: rooms?)?\b|^(?:the )?(?:hall|lounge)s?\b/, 'living'],
  [/^(?:the )?(?:kids?'? |children'?s? |guest )?bed ?rooms?\b|^(?:the )?(?:kids?'?|guest) rooms?\b/, 'bedroom'],
  [/^(?:the )?dining(?: room)?\b/, 'dining'],
  [/^(?:the )?kitchens?\b/, 'kitchen'],
  [/^(?:the )?(?:study|home office|office)(?: room)?\b/, 'study'],
];
const WHERE = /^(?:the )?(front|road|street|back|rear|north|south|east|west)(?:ern)?(?:[- ]facing)?(?: side| wall)?(?: of the (?:house|home|plot))?\b/;
const toWhere = (w: string): Where => (/front|road|street/.test(w) ? 'front' : /back|rear/.test(w) ? 'rear' : (w as Where));

/** What follows the word: "off the master bedroom and the living room", "at the back", "5 ft deep". */
function after(text: string, b: BalconyRead): number {
  let i = 0;
  let linked = false; // a preposition has been read, so names now belong to the balcony
  for (;;) {
    const gap = text.slice(i).match(/^\s*/)![0].length;
    const s = text.slice(i + gap);
    const step = (n: number) => (i += gap + n);
    let m: RegExpMatchArray | null;
    if ((m = s.match(/^(?:should be |to be |of )?(\d+(?:\.\d+)?)\s*-?\s*(ft|feet|foot|'|m\b|met(?:er|re)s?)(?:\s*(?:deep|wide|depth))?/))) {
      b.depth = Number(m[1]) * (m[2][0] === 'm' ? 3.281 : 1);
      step(m[0].length);
      continue;
    }
    if ((m = s.match(/^(?:off|for|from|in|on|to|at|outside|of|with|attached to|connected to|next to|facing|towards?|overlooking)\b(?=\s+(?:the |each |every |all |both |my |our )*(?:first|second|top|upper|1st|2nd|upstairs|master|living|drawing|family|sitting|hall|lounge|bed|kid|guest|child|dining|kitchen|study|home office|office|front|road|street|back|rear|north|south|east|west))/))) {
      linked = true;
      step(m[0].length);
      continue;
    }
    if (linked && (m = s.match(/^(?:the )?(?:(?:first|second|top|upper|1st|2nd)[- ]floor|upstairs)(?:'s)?\b/))) {
      step(m[0].length);
      continue;
    }
    if ((m = s.match(/^(?:be )?(bigger|larger|deeper|smaller|shallower)\b/))) {
      b.deeper = /small|shallow/.test(m[1]) ? -1 : 1;
      step(m[0].length);
      continue;
    }
    if (linked && (m = s.match(/^(each|every|all|both|my|our)\b(?: of)?(?: the)?/))) {
      if (!/my|our/.test(m[1])) b.every = true;
      step(m[0].length);
      continue;
    }
    if (linked && (m = s.match(/^(?:and|&|,|or)\s+(?=(?:off |for |in |on |at |to )?(?:the |each |every |all )?(?:master|living|drawing|family|sitting|hall|lounge|bed|kid|guest|child|front|back|rear)\b)/)) && !/^(?:and|&|,|or)\s+\S+(?:\s+\S+){0,2}\s+(?:in|on|at|to|facing|bigger|larger|smaller|with)\b/.test(s)) {
      step(m[0].length);
      continue;
    }
    if (linked && (m = s.match(WHERE))) {
      b.where = [...(b.where ?? []), toWhere(m[1])];
      step(m[0].length);
      continue;
    }
    const room = linked ? ROOMS.map(([re, t]) => [s.match(re), t] as const).find(([x]) => x) : undefined;
    if (room) {
      if (/rooms\b/.test(room[0]![0])) b.every = true;
      b.rooms = [...new Set([...(b.rooms ?? []), room[1]])];
      step(room[0]![0].length);
      continue;
    }
    if ((m = s.match(/^(?:too|also|please|upstairs|as well|deep|instead)\b/))) {
      step(m[0].length);
      continue;
    }
    return i;
  }
}

/** What comes before it: "add two 5 ft deep front", "no", "master bedroom with a". Returns where the phrase starts. */
function before(text: string, b: BalconyRead, plural: boolean): number {
  let end = text.length;
  let counted = false;
  let joined = false;
  for (;;) {
    const s = text.slice(0, end).replace(/\s+$/, '');
    const cut = (m: RegExpMatchArray) => (end = s.length - m[0].length);
    let m: RegExpMatchArray | null;
    if ((m = s.match(/(?<![\w.])(\d+(?:\.\d+)?)\s*-?\s*(ft|feet|foot|'|m|met(?:er|re)s?)(?:[\s-]*(?:deep|wide))?$/))) {
      b.depth = Number(m[1]) * (m[2][0] === 'm' ? 3.281 : 1);
      cut(m);
    } else if ((m = s.match(/\b(?:no|without|remove|delete|drop|skip|don't|dont|do not|not)(?:\s+(?:want|need|have|add|any|the|a|all))*$/))) {
      b.on = false;
      cut(m);
    } else if ((m = s.match(/(?<![\w.])(one|single|two|three|four|five|six|both|[1-6])$/))) {
      if (m[1] !== 'both' || !plural) b.count = NUM[m[1]] ?? Number(m[1]);
      else b.every = undefined;
      counted = true;
      cut(m);
    } else if ((m = s.match(/\b(an?)$/))) {
      const each = s.match(/\b(?:each|every)\s+(master bed ?room|bed ?room)\s+an?$/);
      if (each) {
        // "give each bedroom a balcony"
        b.rooms = [ROOMS.find(([re]) => re.test(each[1]))![1]];
        b.every = true;
        end = s.length - each[0].length;
        continue;
      }
      if (!counted && !plural) b.one = true;
      cut(m);
    } else if ((m = s.match(/\b(bigger|larger|deeper|wider|smaller|shallower|narrower)$/))) {
      b.deeper = /small|shallow|narrow/.test(m[1]) ? -1 : 1;
      cut(m);
    } else if ((m = s.match(/\b(front|rear|back|road[- ]side|(?:north|south|east|west)(?:ern)?(?:[- ]facing|[- ]side)?)$/))) {
      b.where = [...(b.where ?? []), toWhere(m[1].replace(/ern.*|[- ].*/, ''))];
      cut(m);
    } else if (!joined && (m = s.match(/\b(master bed ?room|living room|bed ?room|kitchen|study)$/))) {
      // "a bedroom balcony"
      b.rooms = [...new Set([...(b.rooms ?? []), ROOMS.find(([re]) => re.test(m![1]))![1]])];
      cut(m);
    } else if ((m = s.match(/\b(?:add|another|more|extra)$/))) {
      b.more = true;
      cut(m);
    } else if ((m = s.match(/\b(?:give|put|include|want|need|make|build|please|also|and|some|the|big|large|small|deep|nice|private|open|make the|should have|to have|gets?|has|have|having|with|i|we|me|us|would like|like|to|it|its|all|plus)$/))) {
      if (/^(?:with|has|have|having|gets?|should have)$/.test(m[0])) {
        joined = true;
        // "master bedroom with a balcony": the room is named, but it is also a room request, so it stays in the text.
        const owner = s.slice(0, s.length - m[0].length).replace(/\s+(?:should|must|to|will)?\s*$/, '');
        const each = /\b(each|every|all|both)\s+(?:the\s+)?[\w ]+$/.test(owner.slice(-24));
        const hit = owner.match(/\b(master bed ?room|living room|drawing room|hall|lounge|bed ?rooms?|kitchen|study)$/);
        if (hit && !/\d\s*$/.test(owner.slice(0, owner.length - hit[0].length))) {
          b.rooms = [...new Set([...(b.rooms ?? []), ROOMS.find(([re]) => re.test(hit[0]))![1]])];
          if (each || /rooms$/.test(hit[0])) b.every = true;
        }
        cut(m);
        return end;
      }
      cut(m);
    } else return end;
  }
}

/** The balcony request in a text (undefined when it has none), and the text without it. */
export function readBalcony(text: string): { read?: BalconyRead; rest: string } {
  const all: BalconyRead[] = [];
  let rest = '';
  let left = text;
  for (;;) {
    const m = left.toLowerCase().match(/\bbalcon(y|ies)\b/);
    if (!m) break;
    const b: BalconyRead = m[1] === 'y' ? { on: true, one: true } : { on: true };
    const low = left.toLowerCase();
    const end = m.index! + m[0].length;
    const start = before(low.slice(0, m.index!), b, m[1] === 'ies');
    const stop = end + after(low.slice(end), b);
    all.push(b);
    rest += `${left.slice(0, start).trimEnd()} `;
    left = left.slice(stop);
  }
  if (!all.length) return { rest: text };
  // "with a balcony ... balcony off the master bedroom": the mention with details wins over the plain one.
  const read = all.reduce((a, b) => {
    const rooms = [...new Set([...(a.rooms ?? []), ...(b.rooms ?? [])])];
    const where = [...new Set([...(a.where ?? []), ...(b.where ?? [])])];
    const named = !!rooms.length;
    return {
      on: b.on === false && !a.rooms && a.on ? false : a.on === false ? b.on : a.on,
      depth: b.depth ?? a.depth,
      deeper: b.deeper ?? a.deeper,
      every: a.every || b.every,
      one: a.one && b.one,
      more: a.more || b.more,
      count: named ? (a.rooms && b.rooms ? undefined : b.rooms ? b.count : a.count) : (b.count ?? a.count),
      ...(named ? { rooms } : {}),
      ...(where.length ? { where } : {}),
    };
  });
  const tidy = `${rest}${left}`
    .replace(/\s+([,.;!?])/g, '$1')
    .replace(/([,;.])(?:\s*[,;.])+/g, '$1')
    .replace(/^\s*(?:[,;.]|and\b|&)\s*/i, '')
    .replace(/[\s,;]+(?:and|&|with)?\s*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return { read, rest: /[a-z0-9]/i.test(tidy) ? tidy : '' };
}

/** A read request applied to what the plan has now; undefined = no balconies. `notes` says what it could not follow. */
export function applyBalcony(read: BalconyRead, now: BalconyWish | undefined, roadSide: Side): { balcony?: BalconyWish; notes: string[] } {
  const notes: string[] = [];
  if (read.on === false && !(read.rooms?.length && now)) return { notes };
  if (read.on === false) {
    const rooms = now!.rooms?.filter((r) => !read.rooms!.includes(r));
    return rooms?.length ? { balcony: { ...now!, rooms, count: undefined }, notes } : { notes };
  }
  const sides = [
    ...new Set(
      (read.where ?? []).flatMap((w): ('front' | 'rear')[] => {
        if (w === 'front' || w === 'rear') return [w];
        const s = w[0].toUpperCase() as Side;
        if (s === roadSide) return ['front'];
        if (s === OPPOSITE[roadSide]) return ['rear'];
        notes.push(`Balconies go on the road side or the back, so the one asked for on the ${w} is on the road side.`);
        return ['front'];
      }),
    ),
  ];
  const raw = read.depth ?? (now?.depth ?? DEFAULT_DEPTH) + (read.deeper ?? 0);
  const depth = Math.round(Math.max(3, Math.min(6, raw)) * 10) / 10;
  if (read.depth && Math.abs(depth - read.depth) > 0.06) notes.push(`Balconies can be 3 to 6 ft deep, so this one is ${depth} ft.`);
  // "Each bedroom" means the master bedroom as well.
  const rooms = read.every && read.rooms?.includes('bedroom') ? [...new Set<RoomType>(['master_bedroom', ...read.rooms])] : read.rooms;
  const count = read.count ?? (read.one && !rooms && !read.every && (!now || read.more) ? 1 : undefined);
  const wide = now && !now.rooms && !now.count; // every room that suits has one already
  if (now && read.more && count && !rooms) return { balcony: { ...now, depth, ...(wide ? {} : { count: Math.min(6, (now.count ?? now.rooms?.length ?? 0) + count) }), ...(sides.length ? { sides: [...new Set([...(now.sides ?? ['front' as const]), ...sides])] } : {}) }, notes };
  // "make the balcony 5 ft deep" changes the one there is; naming rooms, a number or a side asks again.
  const again = !now || rooms || count || read.every;
  const balcony: BalconyWish = again
    ? {
        depth,
        ...(rooms?.length ? { rooms: now?.rooms && !read.every ? [...new Set([...now.rooms, ...rooms])] : rooms } : {}),
        ...(count && !(rooms?.length && count <= rooms.length) ? { count } : {}),
        ...(read.every ? { every: true } : {}),
        ...(sides.length ? { sides } : now?.sides ? { sides: now.sides } : {}),
      }
    : { ...now, depth, ...(sides.length ? { sides } : {}) };
  return { balcony, notes };
}

const LABEL: Partial<Record<RoomType, string>> = { master_bedroom: 'master bedroom', living: 'living room', bedroom: 'bedroom', study: 'study', dining: 'dining room', kitchen: 'kitchen' };

/** The same request in words, for the setup questions and the explanation. */
export function describeBalcony(b: BalconyWish): string {
  const rooms = b.rooms?.map((r) => (b.every && r === 'bedroom' ? 'bedrooms' : LABEL[r] ?? r));
  const what = (b.count === 1 && !b.rooms) || (b.rooms?.length === 1 && !b.every && !b.count) ? `a ${b.depth} ft deep balcony` : `${b.count ? `${b.count} ` : ''}${b.depth} ft deep balconies`;
  const more = b.rooms && b.count && b.count > b.rooms.length ? ', with one of them' : '';
  const back = b.sides?.includes('rear') ? (b.sides.includes('front') ? ' at the front and back' : ' at the back') : '';
  return `${what}${rooms?.length ? `${more} off the ${rooms.join(' and the ')}` : ''}${back}`;
}
