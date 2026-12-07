import { floorsLabel } from '../project/massing';
import { SQFT_PER_M2, type Box, type ProjectLayout, type Tower } from '../project/types';

/**
 * DXF (R12, ASCII) of a project's site plan or a tower's typical floor, 1 unit = 1 mm,
 * y flipped so north is up in CAD. Simple closed outlines and text on named layers.
 */
const LAYERS: [string, number][] = [
  ['P-LAND', 8],
  ['P-SETBACK', 9],
  ['P-ROAD', 8],
  ['P-TOWER', 7],
  ['P-FLAT', 3],
  ['P-CORE', 1],
  ['P-PARKING', 5],
  ['P-LANDSCAPE', 3],
  ['P-AMENITY', 6],
  ['P-TEXT', 7],
];

class Dxf {
  out: string[] = [];
  constructor(private H: number) {}
  private p = (...pairs: (string | number)[]) => {
    for (const v of pairs) this.out.push(String(v));
  };
  private X = (m: number) => Math.round(m * 1000);
  private Y = (m: number) => Math.round((this.H - m) * 1000);
  line(layer: string, x1: number, y1: number, x2: number, y2: number) {
    this.p(0, 'LINE', 8, layer, 10, this.X(x1), 20, this.Y(y1), 30, 0, 11, this.X(x2), 21, this.Y(y2), 31, 0);
  }
  rect(layer: string, b: Box) {
    this.line(layer, b.x, b.y, b.x + b.w, b.y);
    this.line(layer, b.x + b.w, b.y, b.x + b.w, b.y + b.h);
    this.line(layer, b.x + b.w, b.y + b.h, b.x, b.y + b.h);
    this.line(layer, b.x, b.y + b.h, b.x, b.y);
  }
  text(x: number, y: number, h: number, s: string, center = true) {
    this.p(0, 'TEXT', 8, 'P-TEXT', 10, this.X(x), 20, this.Y(y), 30, 0, 40, Math.round(h * 1000), 1, s.replace(/[^\x20-\x7e]/g, ''));
    if (center) this.p(72, 1, 73, 2, 11, this.X(x), 21, this.Y(y), 31, 0);
  }
  done(): string {
    const head = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', String(LAYERS.length)];
    for (const [n, c] of LAYERS) head.push('0', 'LAYER', '2', n, '70', '0', '62', String(c), '6', 'CONTINUOUS');
    head.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');
    return [...head, ...this.out, '0', 'ENDSEC', '0', 'EOF'].join('\r\n');
  }
}

export function siteToDxf(l: ProjectLayout): string {
  const d = new Dxf(l.land.D);
  d.rect('P-LAND', { x: 0, y: 0, w: l.land.W, h: l.land.D });
  d.rect('P-SETBACK', { x: l.setback, y: l.setback, w: l.land.W - 2 * l.setback, h: l.land.D - 2 * l.setback });
  for (const b of l.fireRoad) d.rect('P-ROAD', b);
  if (l.dropOff) d.rect('P-ROAD', l.dropOff);
  for (const p of l.surfaceParking) {
    d.rect('P-PARKING', p.box);
    d.text(p.box.x + p.box.w / 2, p.box.y + p.box.h / 2, 1.2, `${p.spaces} CARS`);
  }
  if (l.basement) d.rect('P-PARKING', l.basement.box);
  for (const p of l.park) {
    d.rect('P-LANDSCAPE', p);
    d.text(p.x + p.w / 2, p.y + p.h / 2, 2, 'PARK');
  }
  for (const [b, name] of [
    [l.pool, 'POOL'],
    [l.play, 'PLAY'],
    [l.clubhouse, 'CLUBHOUSE'],
  ] as const)
    if (b) {
      d.rect('P-AMENITY', b);
      d.text(b.x + b.w / 2, b.y + b.h / 2, 1.2, name);
    }
  for (const t of l.towers) {
    d.rect('P-TOWER', t.box);
    d.text(t.box.x + t.box.w / 2, t.box.y + t.box.h / 2 - 1.2, 1.8, t.label.toUpperCase());
    d.text(t.box.x + t.box.w / 2, t.box.y + t.box.h / 2 + 1.4, 1.2, `${floorsLabel(t.floors, l.stilt)} - ${Object.values(t.perFloor).reduce((a, b) => a + b, 0) * t.floors} FLATS`);
  }
  d.text(l.land.W / 2, l.land.D + 6, 2, `${l.name.toUpperCase()} - SITE PLAN - ${Math.round(l.areas.landM2 * SQFT_PER_M2)} SQ FT`);
  return d.done();
}

export function plateToDxf(t: Tower): string {
  const p = t.plate;
  const d = new Dxf(p.depth);
  d.rect('P-TOWER', { x: 0, y: 0, w: p.length, h: p.depth });
  for (const f of p.flats) {
    d.rect('P-FLAT', f.box);
    d.text(f.box.x + f.box.w / 2, f.box.y + f.box.h / 2 - 0.5, 0.8, f.label);
    d.text(f.box.x + f.box.w / 2, f.box.y + f.box.h / 2 + 0.7, 0.55, `${f.carpet} SQ FT CARPET`);
  }
  d.rect('P-CORE', p.core.box);
  d.text(p.core.box.x + p.core.box.w / 2, p.core.box.y + p.core.box.h / 2, 0.6, `CORE ${p.core.lifts}L ${p.core.stairs}S`);
  d.rect('P-ROAD', p.corridor);
  for (const s of p.services) d.rect('P-CORE', s);
  d.text(p.length / 2, p.depth + 3, 1, `${t.label.toUpperCase()} - TYPICAL FLOOR`);
  return d.done();
}

/** Area statement and money as CSV, for a spreadsheet. */
export function projectCsv(l: ProjectLayout): string {
  const a = l.areas;
  const m = l.money;
  const sq = (m2: number) => Math.round(m2 * SQFT_PER_M2);
  const rows: (string | number)[][] = [
    ['INDUS feasibility', l.name, l.strategy],
    [],
    ['Area statement', 'sq ft', 'm2'],
    ['Land', sq(a.landM2), Math.round(a.landM2)],
    ['FSI allowed', sq(a.permissibleFsiM2), Math.round(a.permissibleFsiM2)],
    ['FSI proposed', sq(a.proposedFsiM2), Math.round(a.proposedFsiM2)],
    ['Premium FSI used', sq(a.premiumUsedM2), Math.round(a.premiumUsedM2)],
    ['Ground coverage', sq(a.coverageM2), Math.round(a.coverageM2)],
    ['Open space (park)', sq(a.openSpaceM2), Math.round(a.openSpaceM2)],
    ['Carpet area', Math.round(a.carpetSqft), Math.round(a.carpetSqft / SQFT_PER_M2)],
    ['Saleable area', Math.round(a.saleableSqft), Math.round(a.saleableSqft / SQFT_PER_M2)],
    ['Basement', sq(a.basementM2), Math.round(a.basementM2)],
    [],
    ['Flats', 'carpet sq ft', 'wanted', 'built'],
    ...a.flats.map((f) => [f.label, f.carpet, f.wanted, f.built]),
    ['Total', '', '', a.totalFlats],
    [],
    ['Parking', 'cars'],
    ['Required', a.ecsRequired],
    ['Open', a.ecsSurface],
    ['Stilt', a.ecsStilt],
    ['Basement', a.ecsBasement],
    [],
    ['Towers', 'floors', 'height m', 'flats per floor', 'plate m', 'lifts', 'stairs'],
    ...l.towers.map((t) => [t.label, t.floors, t.height, Object.values(t.perFloor).reduce((x, y) => x + y, 0), `${t.plate.length} x ${t.plate.depth}`, t.plate.core.lifts, t.plate.core.stairs]),
    [],
    ['Money', 'rupees'],
    ['Land', Math.round(m.land)],
    ...m.breakdown.map((b) => [b.label, Math.round(b.amount)]),
    ['Premium FSI', Math.round(m.premiumFsi)],
    ['Approvals', Math.round(m.approvals)],
    ['Design, marketing, finance', Math.round(m.soft)],
    ['Total cost', Math.round(m.totalCost)],
    ['Revenue', Math.round(m.revenue)],
    ['Profit', Math.round(m.profit)],
    ['Margin %', Math.round(m.margin * 1000) / 10],
    ['Break-even rate per sq ft', Math.round(m.breakEvenRate)],
    [],
    ['Checks', 'ok', 'detail'],
    ...l.checks.map((c) => [c.label, c.ok ? 'yes' : 'NO', c.detail]),
  ];
  return rows.map((r) => r.map((v) => (typeof v === 'string' && /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',')).join('\n');
}
