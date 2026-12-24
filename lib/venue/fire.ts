import { readBrief } from './adjust';
import { planVenue, type VenuePlan } from './furnish';
import { breaks, givesText } from './menu';
import { ASSEMBLY } from './stairs';
import type { VenueBrief } from './types';

/** One stair or two, with what the other would give, for a button beside the plan. */
export interface FireChoice {
  /** Two stairs are planned now; the choice is to go back to one. */
  on: boolean;
  /** The brief to use if the user takes it. Null when a second stair does not work here. */
  brief: VenueBrief | null;
  gives: string;
  /** Why a second stair does not work here. */
  why?: string;
  /** The other way to meet the rule: under 50 people in the building, where one stair is enough. */
  fewer?: { brief: VenueBrief; seats: number; gives: string };
}

const with_ = (b: VenueBrief, fireStairs: boolean): VenueBrief => ({ ...b, site: { ...b.site, fireStairs } });

/** The plan with as many guests as one stair allows. */
function underFifty(b: VenueBrief, now: VenuePlan): FireChoice['fewer'] {
  let seats = ASSEMBLY - 1 - now.brief.kitchen.staffPerShift - now.furnished.seats.privateDining;
  let best: FireChoice['fewer'];
  // A small space can seat more when asked for slightly fewer, so try a few numbers below the limit.
  for (let k = 0; k < 5 && seats >= 12 && seats > (best?.seats ?? 0); k++) {
    const brief = { ...b, seating: { ...b.seating, seats } };
    const read = readBrief(brief).brief;
    if (read.seating.seats !== seats) return undefined; // the notes ask for a number
    const p = planVenue(read);
    const { placed, privateDining } = p.furnished.seats;
    // Whole tables can seat one more than asked, and fewer guests may keep a bigger kitchen team.
    const over = placed + privateDining + p.brief.kitchen.staffPerShift - (ASSEMBLY - 1);
    if (over <= 0 && placed > (best?.seats ?? 0) && !breaks(p, now)) best = { brief, seats: placed, gives: givesText(p, now) };
    if (over <= 0 && placed >= seats - 2) break;
    seats -= Math.max(1, over);
  }
  return best;
}

/** `b` is the brief as answered (its notes unread); `now` is its plan. Null when one stair is enough. */
export function fireChoice(b: VenueBrief, now: VenuePlan): FireChoice | null {
  const check = now.furnished.checks.find((c) => c.id === 'fire_exits');
  if (!check) return null;
  const on = readBrief(b).brief.site.fireStairs;
  if (!on && check.ok) return null;
  const brief = with_(b, !on);
  const read = readBrief(brief).brief;
  if (read.site.fireStairs === on) return null; // the notes say so: the button could not change it
  const p = planVenue(read);
  const fewer = on ? undefined : underFifty(b, now);
  if (on) return { on, brief, gives: givesText(p, now) };
  const fire = p.furnished.checks.find((c) => c.id === 'fire_exits');
  if (p.furnished.seats.placed === 0) return { on, brief: null, gives: '', why: 'Two full-size stairs leave no room for tables.', fewer };
  const broken = fire && !fire.ok ? fire : breaks(p, now);
  return broken ? { on, brief: null, gives: '', why: broken.detail, fewer } : { on, brief, gives: givesText(p, now), fewer };
}
