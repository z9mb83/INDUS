import type { Constraints, FloorPlan, Issue, PlacedRoom, Rect, Scores } from '../schema';
import { ROOM_DEFAULTS, VASTU, VASTU_WEIGHT, dirDistance } from './rules';
import { aspect, sharedWall } from './geometry';
import { MIN_DOOR_WALL } from './doors';
import { NEEDS_DAYLIGHT } from './daylight';

export { computeDoors } from './doors';
export interface Evaluation {
  scores: Scores;
  issues: Issue[];
  penalty: number; // extra search penalty (not shown)
}

export function evaluate(
  floors: FloorPlan[],
  c: Constraints,
  site: { building: Rect; plotArea: number; openArea: number },
  extraIssues: Issue[],
  unreachableCount: number,
): Evaluation {
  const issues: Issue[] = [...extraIssues];
  const all = floors.flatMap((f) => f.rooms.filter((r) => !(r.id.includes('@') && r.type === 'staircase') && !r.id.startsWith('duct-')));
  const specs = new Map(c.rooms.map((r) => [r.id, r]));

  // Placement: zoning targets and user-stated directions (Vastu checks only when enabled, Phase 2)
  let placeSum = 0;
  let placeN = 0;
  const vw = VASTU_WEIGHT[c.vastu];
  for (const r of all) {
    const spec = specs.get(r.id);
    if (!spec || r.type === 'hallway') continue;
    const target = spec.direction;
    if (target) {
      const d = dirDistance(r.actualDirection, target);
      const w = spec.pinned ? 3 : 1; // what the user asked for counts triple
      placeSum += w * (d === 0 ? 1 : d === 1 ? 0.6 : 0.15);
      placeN += w;
      if (spec.pinned && d > 1)
        issues.push({ severity: 'warning', code: 'direction-missed', message: `${r.label} was requested in the ${target} but sits in the ${r.actualDirection}.`, rooms: [r.id] });
    }
    if (vw > 0) {
      const v = VASTU[r.type];
      if (v.avoid.includes(r.actualDirection)) {
        placeSum += 0;
        placeN++;
        issues.push({
          severity: c.vastu === 'strict' ? 'error' : 'warning',
          code: 'vastu-avoid',
          message: `${r.label} sits in the ${r.actualDirection} zone, which Vastu advises against (prefer ${v.prefer.slice(0, 2).join(' or ')}).`,
          rooms: [r.id],
        });
      }
    }
  }
  let placement = placeN ? (placeSum / placeN) * 100 : 100;
  // A flat has no road front. Good zoning there means privacy: bedrooms and shared baths open off a passage
  // or the stair landing, not straight off the living or dining room.
  if (c.openSides) {
    const quiet = floors.flatMap((f) => {
      const halls = f.rooms.filter((r) => r.type === 'hallway' && !r.id.startsWith('duct-'));
      return f.rooms
        .filter((r) => ['bedroom', 'master_bedroom', 'bathroom', 'toilet'].includes(r.type) && !specs.get(r.id)?.parent)
        .map((r) => halls.some((h) => (sharedWall(h, r)?.length ?? 0) >= MIN_DOOR_WALL));
    });
    // A studio is one room: there is no privacy to keep.
    const studio = !floors.some((f) => f.rooms.some((r) => r.type === 'bedroom' || r.type === 'master_bedroom'));
    placement = studio || !quiet.length ? 100 : (quiet.filter(Boolean).length / quiet.length) * 100;
  }

  // Adjacency
  const placedById = new Map<string, PlacedRoom>();
  for (const f of floors) for (const r of f.rooms) placedById.set(r.id, r);
  let sat = 0;
  for (const [a, b] of c.required) {
    const ra = placedById.get(a);
    const rb = placedById.get(b);
    const w = ra && rb ? sharedWall(ra, rb) : null;
    const sameFloor = floors.some((f) => f.rooms.includes(ra!) && f.rooms.includes(rb!));
    if (w && sameFloor && w.length >= MIN_DOOR_WALL) sat++;
    else if (ra && rb)
      issues.push({ severity: 'warning', code: 'adjacency-missing', message: `${ra.label} and ${rb.label} should share a wall.`, rooms: [a, b] });
  }
  let violations = 0;
  for (const [a, b] of c.forbidden) {
    const ra = placedById.get(a);
    const rb = placedById.get(b);
    if (!ra || !rb) continue;
    const sameFloor = floors.some((f) => f.rooms.includes(ra) && f.rooms.includes(rb));
    if (sameFloor && sharedWall(ra, rb)) {
      violations++;
      issues.push({ severity: 'warning', code: 'adjacency-forbidden', message: `${ra.label} should not share a wall with ${rb.label}.`, rooms: [a, b] });
    }
  }
  const adjacency = Math.max(0, (c.required.length ? (sat / c.required.length) * 100 : 100) - violations * 15 - unreachableCount * 15);

  // Proportions & minimum sizes
  let propSum = 0;
  for (const r of all) {
    const d = ROOM_DEFAULTS[r.type];
    const spec = specs.get(r.id);
    const minArea = spec?.minArea ?? d.minArea;
    const minSide = spec?.minSide ?? d.minSide;
    let s = 1;
    const asp = aspect(r);
    if (asp > d.maxAspect) {
      s -= Math.min(0.5, (asp - d.maxAspect) * 0.25);
      if (asp > d.maxAspect + 0.5)
        issues.push({ severity: 'info', code: 'narrow', message: `${r.label} is long and narrow (${r.w.toFixed(1)} x ${r.h.toFixed(1)} ft).`, rooms: [r.id] });
    }
    if (Math.min(r.w, r.h) < minSide - 0.05) {
      s -= 0.3;
      issues.push({ severity: 'warning', code: 'min-side', message: `${r.label} is ${Math.min(r.w, r.h).toFixed(1)} ft wide; minimum is ${minSide} ft.`, rooms: [r.id] });
    }
    if (r.area < minArea - 0.5) {
      s -= 0.4;
      issues.push({ severity: 'error', code: 'min-area', message: `${r.label} is ${Math.round(r.area)} sq ft; minimum is ${minArea} sq ft (NBC).`, rooms: [r.id] });
    }
    propSum += Math.max(0, s);
  }
  const proportions = all.length ? (propSum / all.length) * 100 : 100;

  // Space use: ground coverage near 55-70% and some open space.
  const coverage = (site.building.w * site.building.h) / site.plotArea;
  let spaceUse = 100 - Math.max(0, Math.abs(coverage - 0.62) - 0.08) * 250;
  if (site.openArea <= 0) spaceUse -= 10;
  // A flat has no ground of its own: what counts is how much of its floor is rooms. Passages, landings and
  // ducts up to a tenth of it are normal; the score falls as they take more.
  if (c.openSides) {
    const placed = floors.flatMap((f) => f.rooms);
    const sum = (list: PlacedRoom[]) => list.reduce((s, r) => s + r.w * r.h, 0);
    const lost = sum(placed.filter((r) => r.type === 'hallway')) / Math.max(1, sum(placed));
    spaceUse = 100 - Math.max(0, lost - 0.1) * 300;
  }
  spaceUse = Math.max(0, Math.min(100, spaceUse));

  // Daylight: living rooms, bedrooms and kitchens with a window. Baths can use a shaft, so they are only a note.
  let lightSum = 0;
  let lightN = 0;
  let dark = 0;
  for (const f of floors) {
    const lit = new Set(f.windows.map((w) => w.roomId));
    const airless: PlacedRoom[] = [];
    for (const r of f.rooms) {
      if (specs.get(r.id)?.dim) continue;
      const living = NEEDS_DAYLIGHT.has(r.type);
      if (['bathroom', 'toilet'].includes(r.type)) {
        if (!lit.has(r.id) && !f.rooms.some((d) => d.id.startsWith('duct-') && sharedWall(d, r))) airless.push(r);
        continue;
      }
      if (!living && r.type !== 'kitchen') continue;
      const w = living ? 1 : 0.5;
      lightN += w;
      if (lit.has(r.id)) {
        lightSum += w;
        continue;
      }
      dark += living ? 25 : 8;
      issues.push({
        severity: 'warning',
        code: 'no-window',
        message: living
          ? `${r.label} has no outside wall for a window. Fewer rooms on this floor, or a small open court beside it, would give it daylight.`
          : `${r.label} has no outside wall for a window. It needs a chimney and a ventilation shaft.`,
        rooms: [r.id],
      });
    }
    if (airless.length) {
      dark += airless.length * 1.5;
      issues.push({ severity: 'info', code: 'needs-shaft', message: `${airless.map((r) => r.label).join(', ')}: no outside wall, so plan a ventilation shaft or an exhaust fan.`, rooms: airless.map((r) => r.id) });
    }
  }
  const daylight = lightN ? (lightSum / lightN) * 100 : 100;

  const wPlace = 0.15 + 0.1 * Math.min(vw, 2);
  const overall = (placement * wPlace + adjacency * 0.3 + proportions * 0.35 + spaceUse * 0.15 + daylight * 0.2) / (wPlace + 1);
  const missed = issues.filter((i) => i.code === 'direction-missed').length;
  const penalty = unreachableCount * 20 + missed * 12 + dark;

  return {
    scores: {
      overall: Math.round(overall),
      placement: Math.round(placement),
      adjacency: Math.round(adjacency),
      proportions: Math.round(proportions),
      spaceUse: Math.round(spaceUse),
      daylight: Math.round(daylight),
    },
    issues,
    penalty,
  };
}
