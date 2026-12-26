import type { Layout } from '../schema';
import { roofOf } from '../solver/roof';
import type { Estimate, ItemId } from './estimate';

/**
 * The estimate split into the stages a house is built in, so its owner knows how much is needed when.
 * Each stage is the cost of the work done in it, with its share of GST. It adds up to the estimate.
 */
export interface Stage {
  name: string;
  /** What is done by the end of it. */
  work: string;
  amount: number;
  /** This stage and all before it. */
  sofar: number;
}
export interface PaymentPlan {
  stages: Stage[];
  /** Kept aside for surprises: in the estimate, but not owed at any stage. */
  reserve: number;
}

// Pipes and wires go into the walls before plaster; fittings and switches come at the end. The split is a usual one.
const HIDDEN = 0.4;

export function paymentPlan(l: Layout, e: Estimate): PaymentPlan {
  const cost = (...ids: ItemId[]) => e.lines.filter((x) => ids.includes(x.id)).reduce((s, x) => s + x.amount, 0);
  const roof = roofOf(l);
  const top = roof.stair?.outer;
  const floors = l.floors.slice(0, roof.level);
  const areas = floors.map((f, i) => l.building.w * l.building.h + (f.balconies ?? []).reduce((s, b) => s + b.w * b.h, 0) + (top && i === floors.length - 1 ? top.w * top.h : 0));
  const built = areas.reduce((s, a) => s + a, 0);
  const services = cost('electric', 'bathroom', 'tank');

  const parts: [string, string, number][] = [
    ['Before work starts', 'Drawings, engineer and permits', cost('fees')],
    ['Foundation', 'Digging, footings and plinth', cost('foundation')],
    ...areas.map((a, i): [string, string, number] => [
      i ? `Floor ${i} frame` : 'Ground floor frame',
      `Columns, beams and the slab above${top && i === areas.length - 1 ? ', with the stair room on the roof' : ''}`,
      (cost('frame') * a) / built,
    ]),
    ['Walls', 'Brickwork, outside and inside', cost('wall9', 'wall4')],
    ['Plaster, pipes and wiring', 'Pipes and wires in the walls, plaster and waterproofing', cost('plaster', 'proof') + services * HIDDEN],
    ['Floors, doors and windows', 'Tiles, kitchen platform, railings, doors and windows', cost('floor', 'bathTile', 'kitchen', 'stairRail', 'balconyRail', 'main', 'outside', 'inside', 'bath', 'terrace', 'sliding', 'window')],
    ['Paint and finishing', `Paint, bathroom fittings and switches${cost('boundary', 'gate', 'paving', 'lawn') ? ', and the work outside' : ''}`, cost('paintIn', 'paintOut', 'boundary', 'gate', 'paving', 'lawn') + services * (1 - HIDDEN)],
  ];

  const before = e.total - cost('gst');
  const taxed = before ? e.total / before : 1;
  const reserve = Math.round(cost('reserve') * taxed);
  let raw = 0;
  let sofar = 0;
  const stages = parts
    .filter(([, , amount]) => amount > 0)
    .map(([name, work, amount], i, all) => {
      raw += amount * taxed;
      const upTo = i === all.length - 1 ? e.total - reserve : Math.round(raw); // rounding never loses a rupee
      const stage = { name, work, amount: upTo - sofar, sofar: upTo };
      sofar = upTo;
      return stage;
    });
  return { stages, reserve };
}

/** The stage in which this much money runs out, or -1 when it covers them all. */
export const runsOutAt = (p: PaymentPlan, budget: number) => p.stages.findIndex((s) => s.sofar > budget);
