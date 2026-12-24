import { readBrief } from './adjust';
import { planVenue, type VenuePlan } from './furnish';
import type { VenueBrief } from './types';

type Menu = VenueBrief['kitchen']['menu'];

/** The other way to settle menu against seats, with what it would give, for a button beside the plan. */
export interface MenuChoice {
  /** The user is keeping the menu now; the choice is to let it shrink. */
  kept: boolean;
  /** The menu the user asked for. */
  asked: Menu;
  /** The menu the button keeps: the one asked for, or medium when large does not work. Null when nothing does. */
  menu: Menu | null;
  /** The brief to use if the user takes it. */
  brief: VenueBrief | null;
  /** "31 seats, 31 mo payback; but there is no car parking" */
  gives: string;
  /** Why the menu asked for is not the one offered. */
  why?: string;
}

/** Checks a plan must not start failing for a menu to be worth offering. (Others are only things to look at.) */
const HARD = new Set(['no_guest_in_kitchen', 'dish_return', 'food_flow', 'rooms_fit', 'equipment_fits', 'cold_store', 'veg_split', 'hood_vents', 'gas_bank', 'under_hood', 'stair_fits']);
/** The first check `p` fails that `now` does not and that rules a plan out. */
export const breaks = (p: VenuePlan, now: VenuePlan) => {
  const already = new Set(failing(now).map((c) => c.id));
  return failing(p).find((c) => HARD.has(c.id) && !already.has(c.id));
};
const failing = (p: VenuePlan) => [...p.layout.checks, ...p.furnished.checks].filter((c) => !c.ok && c.id !== 'seat_target');

/** "45 seats and payback in 14 months, but there is no separate waiting area" */
export function givesText(p: VenuePlan, now: VenuePlan): string {
  const { paybackMonths } = p.program.money;
  const worse = failing(p).length - failing(now).length;
  const more = p.gaveUp.filter((g) => !now.gaveUp.includes(g) && !g.startsWith('the menu') && !g.includes('first floor'));
  return `${p.furnished.seats.placed} seats and ${paybackMonths ? `payback in ${paybackMonths} months` : 'no payback yet'}${more.length ? `, but ${more.join('; ')}` : ''}${worse > 0 ? `. It also has ${worse} more ${worse === 1 ? 'thing' : 'things'} to check` : ''}`;
}

const with_ = (b: VenueBrief, k: Partial<VenueBrief['kitchen']>): VenueBrief => ({ ...b, kitchen: { ...b.kitchen, ...k } });

/** `b` is the brief as answered (its notes unread); `now` is its plan. Null when the menu was not in question. */
export function menuChoice(b: VenueBrief, now: VenuePlan): MenuChoice | null {
  const k = readBrief(b).brief.kitchen;
  const kept = k.keepMenu;
  if (!kept && now.brief.kitchen.menu === k.menu) return null;
  // The notes are read again on top, so a choice they overrule is no choice.
  const plan = (x: VenueBrief) => {
    const r = readBrief(x).brief;
    return r.kitchen.keepMenu === x.kitchen.keepMenu && r.kitchen.menu === x.kitchen.menu ? planVenue(r) : null;
  };
  const gives = (p: VenuePlan) => givesText(p, now);

  if (kept) {
    const brief = with_(b, { menu: k.menu, keepMenu: false });
    const p = plan(brief);
    return p && p.brief.kitchen.menu !== k.menu ? { kept, asked: k.menu, menu: null, brief, gives: gives(p) } : null;
  }
  const tries: VenueBrief[] = [with_(b, { menu: k.menu, keepMenu: true })];
  if (k.menu === 'large' && now.brief.kitchen.menu === 'small') tries.push(with_(b, { menu: 'medium', keepMenu: true, staffPerShift: Math.min(k.staffPerShift, 8) }));
  let read = false;
  let why = '';
  for (const brief of tries) {
    const p = plan(brief);
    if (!p) continue;
    read = true;
    const broken = breaks(p, now);
    if (p.furnished.seats.placed > 0 && !broken) return { kept, asked: k.menu, menu: brief.kitchen.menu, brief, gives: gives(p), why };
    why ||= p.furnished.seats.placed > 0 ? broken!.detail : 'Its kitchen leaves no room for tables.';
  }
  return read ? { kept, asked: k.menu, menu: null, brief: null, gives: '', why } : null;
}
