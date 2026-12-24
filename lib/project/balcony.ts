import type { Layout, PlacedRoom } from '../schema';
import { facesOut, hangBalcony } from '../solver/balcony';
import { M_PER_FT, SQFT_PER_M2, type ProjectInput } from './types';

/**
 * Balconies on the long outside wall of a flat: one off the living room, and one off the master
 * bedroom from 3BHK up. They hang outside the flat's own box, so the rooms, the carpet area and the
 * FSI stay as they are; the towers keep the depth free around them.
 */

/** How wide each balcony is made (ft). Fixed per flat type, so areas are known before the rooms are drawn. */
export function balconyWidths(bhk: number): { living: number; master: number } {
  return { living: bhk <= 1 ? 8 : bhk === 2 ? 9 : bhk === 3 ? 11 : 11.5, master: bhk >= 3 ? 8 : 0 };
}

/** Balcony area of one flat, sq ft; 0 when the project has no balconies. */
export function balconySqft(bhk: number, input: ProjectInput): number {
  const w = balconyWidths(bhk);
  return Math.round((w.living + w.master) * (input.balcony?.depth ?? 0));
}

/** Depth to keep free in front of each long side of a tower, m. */
export const balconyReach = (input: ProjectInput) => (input.balcony?.depth ?? 0) * M_PER_FT;

export const balconyM2 = (sqft: number) => sqft / SQFT_PER_M2;

/** Add balconies `depth` ft deep to a planned flat, on its long outside wall. */
export function addBalconies(plan: Layout, side: 'N' | 'S', depth: number, bhk: number): Layout {
  const want = balconyWidths(bhk);
  const studio = !plan.floors.some((f) => f.rooms.some((r) => r.type === 'bedroom' || r.type === 'master_bedroom'));
  const floors = [...plan.floors];
  for (const [type, nominal, label] of [
    ['living', want.living, 'Balcony'],
    ['master_bedroom', want.master, 'Balcony (Master)'],
  ] as const) {
    if (!nominal) continue;
    const outside = (r: PlacedRoom) => r.type === type && facesOut(r, plan.building, side);
    const k = floors.findIndex((f) => f.rooms.some(outside));
    if (k < 0) continue;
    const room = floors[k].rooms.filter(outside).sort((x, y) => y.w - x.w)[0];
    floors[k] = hangBalcony(floors[k], room, plan.building, side, nominal, depth, label, studio) ?? floors[k];
  }
  return { ...plan, floors };
}
