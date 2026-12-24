import { floorsLabel, towerHomes } from '../project/massing';
import { unitKeyFor } from '../project/units';
import { M_PER_FT, SQFT_PER_M2, type Box, type ProjectLayout, type ShopBlock, type Tower, type UnitPlan } from '../project/types';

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
  ['P-BALCONY', 4],
  ['P-CORE', 1],
  ['P-PARKING', 5],
  ['P-LANDSCAPE', 3],
  ['P-AMENITY', 6],
  ['P-SHOP', 6],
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
    d.text(t.box.x + t.box.w / 2, t.box.y + t.box.h / 2 + 1.4, 1.2, `${floorsLabel(t.floors, l.stilt)} - ${towerHomes(t)} HOMES`);
  }
  if (l.shops) {
    const sh = l.shops;
    d.rect('P-SHOP', sh.box);
    for (const u of sh.groundWorld) d.rect('P-SHOP', u);
    if (sh.coreWorld) d.rect('P-CORE', sh.coreWorld);
    d.text(sh.box.x + sh.box.w / 2, sh.box.y + sh.box.h / 2, 1.4, `SHOPPING BLOCK - ${floorsLabel(sh.floors, false)} - ${sh.shops} SHOPS`);
    d.rect('P-PARKING', sh.parking.box);
    d.text(sh.parking.box.x + sh.parking.box.w / 2, sh.parking.box.y + sh.parking.box.h / 2, 1.2, `${sh.parking.spaces} CARS (SHOPPERS)`);
  }
  d.text(l.land.W / 2, l.land.D + 6, 2, `${l.name.toUpperCase()} - SITE PLAN - ${Math.round(l.areas.landM2 * SQFT_PER_M2)} SQ FT`);
  return d.done();
}

export function plateToDxf(t: Tower, level: 'typical' | 'lower' | 'upper' = 'typical', units?: Map<string, UnitPlan>): string {
  const p = level === 'typical' || !t.suites ? t.plate : t.suites[level];
  const d = new Dxf(p.depth);
  d.rect('P-TOWER', { x: 0, y: 0, w: p.length, h: p.depth });
  const suites = p.flats.filter((f) => f.typeId === 'suite');
  for (const f of p.flats) {
    d.rect('P-FLAT', f.box);
    const u = units?.get(unitKeyFor(f, f.typeId === 'suite' ? t.suites?.entries[suites.indexOf(f)] : undefined));
    for (const b of u?.plan.floors[level === 'upper' ? 1 : 0]?.balconies ?? []) {
      const h = b.h * M_PER_FT;
      d.rect('P-BALCONY', { x: f.box.x + b.x * M_PER_FT, y: b.side === 'N' ? f.box.y - h : f.box.y + f.box.h, w: b.w * M_PER_FT, h });
    }
    d.text(f.box.x + f.box.w / 2, f.box.y + f.box.h / 2 - 0.5, 0.8, f.label);
    d.text(f.box.x + f.box.w / 2, f.box.y + f.box.h / 2 + 0.7, 0.55, `${f.carpet} SQ FT CARPET`);
  }
  d.rect('P-CORE', p.core.box);
  d.text(p.core.box.x + p.core.box.w / 2, p.core.box.y + p.core.box.h / 2, 0.6, `CORE ${p.core.lifts}L ${p.core.stairs}S`);
  d.rect('P-ROAD', p.corridor);
  for (const s of p.services) d.rect('P-CORE', s);
  d.text(p.length / 2, p.depth + 4, 1, `${t.label.toUpperCase()} - ${level === 'typical' ? 'TYPICAL FLOOR' : `SUITE FLOOR, ${level.toUpperCase()} LEVEL`}`);
  return d.done();
}

/** The shopping block's ground floor, road side at the bottom. */
export function shopsToDxf(sh: ShopBlock): string {
  const d = new Dxf(sh.depth);
  const flip = (b: Box): Box => ({ x: b.x, y: sh.depth - b.y - b.h, w: b.w, h: b.h });
  d.rect('P-SHOP', { x: 0, y: 0, w: sh.length, h: sh.depth });
  for (const u of sh.ground) {
    const b = flip(u.box);
    d.rect('P-SHOP', b);
    d.text(b.x + b.w / 2, b.y + b.h / 2 - 0.5, 0.7, u.label.toUpperCase());
    d.text(b.x + b.w / 2, b.y + b.h / 2 + 0.7, 0.5, `${u.carpet} SQ FT CARPET`);
  }
  d.rect('P-ROAD', flip(sh.corridor));
  if (sh.core) d.rect('P-CORE', flip(sh.core));
  d.text(sh.length / 2, sh.depth + 3, 1, `SHOPPING BLOCK - GROUND FLOOR - ${floorsLabel(sh.floors, false)}`);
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
    ...(a.balconySqft ? [['Balconies (outside carpet and FSI)', Math.round(a.balconySqft), Math.round(a.balconySqft / SQFT_PER_M2)]] : []),
    ['Saleable area', Math.round(a.saleableSqft), Math.round(a.saleableSqft / SQFT_PER_M2)],
    ['Basement', sq(a.basementM2), Math.round(a.basementM2)],
    ...(a.commercial
      ? [
          ['Shops, built-up', sq(a.commercial.grossM2), Math.round(a.commercial.grossM2)],
          ['Shops, carpet', Math.round(a.commercial.carpetSqft), Math.round(a.commercial.carpetSqft / SQFT_PER_M2)],
          ['Commercial share %', Math.round(a.commercial.sharePct * 10) / 10, ''],
        ]
      : []),
    [],
    ['Flats', 'carpet sq ft', 'wanted', 'built', ...(a.balconySqft ? ['balcony sq ft'] : [])],
    ...a.flats.map((f) => [f.label, f.carpet, f.wanted, f.built, ...(a.balconySqft ? [f.balcony ?? 0] : [])]),
    ['Total', '', '', a.totalFlats],
    [],
    ['Parking', 'cars'],
    ['Required', a.ecsRequired],
    ['Open', a.ecsSurface],
    ['Stilt', a.ecsStilt],
    ['Basement', a.ecsBasement],
    [],
    ['Towers', 'floors', 'height m', 'flats per floor', 'suites', 'homes', 'plate m', 'lifts', 'stairs'],
    ...l.towers.map((t) => [t.label, t.floors, t.height, Object.values(t.perFloor).reduce((x, y) => x + y, 0), t.suites?.count ?? 0, towerHomes(t), `${t.plate.length} x ${t.plate.depth}`, t.plate.core.lifts, t.plate.core.stairs]),
    ...(l.shops ? [[], ['Shops', 'carpet sq ft'], ...l.shops.ground.map((u) => [u.label, u.carpet]), ...(l.shops.floors > 1 ? l.shops.upper.map((u) => [`${u.label} (each upper floor)`, u.carpet]) : [])] : []),
    ...(l.units?.length
      ? [[], ['Flat plans: rooms', 'clear sq ft'], ...l.units.flatMap((u) => [[`${u.label} (${u.carpet} sq ft)`, ''], ...u.plan.floors.flatMap((f) => f.rooms.filter((r) => !/^(duct|lobby|terrace)-/.test(r.id)).map((r): (string | number)[] => [`  ${r.label}`, Math.round(r.area)]).concat((f.balconies ?? []).map((b) => [`  ${b.label}`, Math.round(b.w * b.h)])))])]
      : []),
    [],
    ['Money', 'rupees'],
    ['Land', Math.round(m.land)],
    ...m.breakdown.map((b) => [b.label, Math.round(b.amount)]),
    ['Premium FSI', Math.round(m.premiumFsi)],
    ['Approvals', Math.round(m.approvals)],
    ['Design, marketing, finance', Math.round(m.soft)],
    ['Total cost', Math.round(m.totalCost)],
    ['Revenue', Math.round(m.revenue)],
    ['  from flats and suites', Math.round(m.flatRevenue)],
    ...(m.shopRevenue ? [['  from shops', Math.round(m.shopRevenue)]] : []),
    ['Profit', Math.round(m.profit)],
    ['Margin %', Math.round(m.margin * 1000) / 10],
    ['Break-even rate per sq ft', Math.round(m.breakEvenRate)],
    [],
    ['Checks', 'ok', 'detail'],
    ...l.checks.map((c) => [c.label, c.ok ? 'yes' : 'NO', c.detail]),
  ];
  return rows.map((r) => r.map((v) => (typeof v === 'string' && /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',')).join('\n');
}
