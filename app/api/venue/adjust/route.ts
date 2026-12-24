import { z } from 'zod';
import { invokeJson, withLlmBudget } from '@/lib/llm/provider';
import { VenueAdjust, describeVenueAdjust, heuristicVenueAdjust, keepVenueAsked } from '@/lib/venue/adjust';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const Body = z.object({ text: z.string().min(1).max(500) });

const SYSTEM = `You turn a restaurant owner's change request into a JSON change for a floor plan.
Fields (all optional; leave out anything not asked for):
seats (exact seat count), addSeats (+/- seats), seatsMax (true = as many as fit),
alcohol (true = a bar serving alcohol), food ("veg" | "nonveg" | "both"), jain, separateVegNonveg,
cuisines {add: [...], remove: [...]} from: north_indian, south_indian, chinese, continental, pizza, bakery, cafe, biryani, tandoor, sweets, juice,
service ("table" | "counter" | "self" | "buffet" | "delivery"), openKitchen, tandoor, bakery, pizzaOven,
coldStore ("walk_in" | "reach_in"), dishwash ("machine" | "manual"), gas ("lpg" | "piped"), delivery, menu ("small" | "medium" | "large"), keepMenu (true: never shrink the menu to fit more seats), staff (per shift),
parking {on, cars, twoWheelers, where ("front" | "side" | "back" | "basement"), valet},
privateDining {on, seats}, outdoor {on, seats}, waiting,
mix {more: [...], none: [...]} from: two, four, six, booth, bar, high, communal,
floors ("G" | "G+M" (mezzanine) | "G+1"), lift, fireStairs (true: a second stair as a fire exit), size {width, depth} in feet,
fitout ("economy" | "standard" | "premium"), avgBill (rupees a head), rentPerMonth, budget (rupees), vastu ("off" | "soft" | "strict").
Only include what the request clearly asks for. Numbers must be plain numbers.`;

/** Venue edits: the rules always read the request; a free model, if reachable, may add what they missed. */
export async function POST(req: Request) {
  let text: string;
  try {
    text = Body.parse(await req.json()).text;
  } catch {
    return Response.json({ error: 'Send {"text": "..."} with the change you want.' }, { status: 400 });
  }
  const rules = heuristicVenueAdjust(text);
  let adj = rules;
  let source = 'rules';
  try {
    const llm = keepVenueAsked(await withLlmBudget(20000, () => invokeJson(VenueAdjust, SYSTEM, `Request: ${text}`)), text);
    // The rules win where both read something: they are tested on these phrasings.
    adj = { ...llm, ...Object.fromEntries(Object.entries(rules).filter(([, v]) => v !== undefined)) };
    source = 'agent';
  } catch {
    /* no model reachable: the rules' reading stands */
  }
  return Response.json({ adjust: adj, changes: describeVenueAdjust(adj), source });
}
