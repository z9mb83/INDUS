import type { Constraints, Issue, OpenSpace, Rect, Side } from '../schema';
import { plotSize } from './geometry';

/**
 * Site planning: carve the road-side open band (parking + lawn) and the
 * setbacks out of the plot; what remains is the building footprint.
 *
 * Works in a road-local frame: u runs along the road frontage, v runs from the
 * road into the plot. toWorld() maps local rects back to plot coordinates.
 */
export interface Site {
  plotRect: Rect;
  building: Rect;
  open: OpenSpace[];
  issues: Issue[];
  frontage: number;
}

function toWorld(side: Side, W: number, D: number, u: number, v: number, du: number, dv: number): Rect {
  switch (side) {
    case 'N':
      return { x: u, y: v, w: du, h: dv };
    case 'S':
      return { x: W - u - du, y: D - v - dv, w: du, h: dv };
    case 'W':
      return { x: v, y: D - u - du, w: dv, h: du };
    case 'E':
      return { x: W - v - dv, y: u, w: dv, h: du };
  }
}

export function computeSite(c: Constraints): Site {
  const { roadSide } = c.plot;
  const { W, D } = plotSize(c.plot);
  const s = c.setbacks;
  const issues: Issue[] = [];
  const F = roadSide === 'N' || roadSide === 'S' ? W : D; // frontage length
  const depthAxis = roadSide === 'N' || roadSide === 'S' ? D : W;
  const maxBand = depthAxis * 0.4;
  const usableFrontage = F;

  // Parking: perpendicular (10 x 18 ft per car) if the plot is deep enough, else parallel (20 x 9).
  const cars = c.parkingCars;
  let parkW = 0;
  let parkD = 0;
  if (cars > 0) {
    const perpendicularOk = depthAxis - s.rear - 18 >= Math.max(20, depthAxis * 0.55);
    if (perpendicularOk) {
      parkW = 10 * cars;
      parkD = 18;
    } else {
      parkW = Math.min(20 * cars, usableFrontage * 0.75);
      parkD = 9;
    }
  }
  const gap = c.parkingSeparateFromLawn && cars > 0 && c.lawnArea > 0 ? 3 : 0;
  const lawnFrontage = Math.max(usableFrontage - parkW - gap, 1);
  const lawnDepth = c.lawnArea / lawnFrontage;
  let band = Math.max(s.front, parkD, lawnDepth);
  if (band > maxBand) {
    band = Math.max(s.front, Math.min(maxBand, Math.max(parkD, s.front)));
    if (lawnDepth > band)
      issues.push({
        severity: 'info',
        code: 'lawn-reduced',
        message: `Lawn reduced to fit: the plot is too shallow for ${Math.round(c.lawnArea)} sq ft of lawn plus a usable house.`,
      });
  }

  // Balconies stay behind the setback line: where the open ground in front is too shallow, the house moves back for them.
  const over = (side: 'front' | 'rear') => (c.balcony && (c.plot.floors ?? 1) > 1 && (c.balcony.sides?.length ? c.balcony.sides : ['front']).includes(side) ? c.balcony.depth : 0);
  if (over('front')) band = Math.max(band, s.front + over('front'));

  const open: OpenSpace[] = [];
  // Put parking at the band end that sits in NW or SE (Vastu-preferred for vehicles).
  const leftEndWorld = toWorld(roadSide, W, D, 0, 0, 1, 1);
  const leftCornerIsNWorSE = (() => {
    const x = leftEndWorld.x < W / 2 ? 'W' : 'E';
    const y = leftEndWorld.y < D / 2 ? 'N' : 'S';
    const corner = `${y}${x}`;
    return corner === 'NW' || corner === 'SE';
  })();
  const parkU = leftCornerIsNWorSE ? 0 : usableFrontage - parkW;
  if (cars > 0) {
    const r = toWorld(roadSide, W, D, parkU, 0, parkW, Math.min(band, Math.max(parkD, 9)));
    open.push({ kind: 'parking', ...r, area: r.w * r.h });
  }
  if (c.lawnArea > 0) {
    const lawnU = cars > 0 ? (leftCornerIsNWorSE ? parkW + gap : 0) : 0;
    const lawnLen = usableFrontage - (cars > 0 ? parkW + gap : 0);
    if (lawnLen > 3) {
      const lawnBandDepth = Math.min(band, Math.max(lawnDepth, s.front));
      const r = toWorld(roadSide, W, D, lawnU, 0, lawnLen, lawnBandDepth);
      open.push({ kind: 'lawn', ...r, area: r.w * r.h });
    }
  }

  const bu0 = s.left;
  const bu1 = F - s.right;
  const bv0 = band;
  const bv1 = depthAxis - s.rear - over('rear');
  if (bu1 - bu0 < 10 || bv1 - bv0 < 10) {
    issues.push({ severity: 'error', code: 'plot-too-small', message: 'After setbacks and open space the buildable area is under 10 ft on one side.' });
  }
  const building = toWorld(roadSide, W, D, bu0, bv0, Math.max(bu1 - bu0, 1), Math.max(bv1 - bv0, 1));
  return { plotRect: { x: 0, y: 0, w: W, h: D }, building, open, issues, frontage: F };
}
