# Builder mode, phase 2: shops, duplex suites and flat plans

Phase 1 plans group housing: towers, flats per floor, parking, park, rule checks and money.
Phase 2 adds three things a builder asked for:

1. A **separate shopping block** at the road front, sold.
2. **Duplex / penthouse suites** on the top two floors of each tower.
3. **Unit plans**: the rooms inside every flat type, furnished, instead of one block per flat.

Everything stays free to run and works without an AI key.

## 1. Shopping block

**What the builder sets** (a new wizard step, "Shops", after the flat mix)
- Shops on or off.
- Commercial share of the total FSI, from 0 to 40%. The default is 15%.
- Shop sizes, from smallest to largest. The default is 300 to 800 sq ft carpet.
- An optional anchor store, such as a supermarket, with its size. The default is 8,000 sq ft.
- Floors in the block: G, G+1 or G+2. The default is G+1.
- Sale rate and build rate for shops. The defaults are ₹15,000 and ₹3,200 per sq ft.

**How it is placed**
- The block sits along the main road, inside the front setback line.
- Customer parking goes between the block and the road, and shoppers enter at their own gate.
- Residents use a separate gate, and the towers move back to make room.
- Inside the block:
  - one row of shops faces the road, with a service corridor behind;
  - the anchor store is at one end;
  - a core with a stair, a lift and toilets serves each upper floor.

**Rules and checks**
- Commercial area counts towards the total FSI.
- A cap on the commercial share is editable, because cities differ. The default is 20%.
- Shop parking is worked out per 100 m² of commercial area. The default is 2 cars per 100 m², and it is editable.
- New checks:
  - commercial share within the cap;
  - shop parking provided;
  - a frontage of at least 30 m so the block fits.

**Money**
- Shop revenue, the block's building cost and its parking are added as their own lines.
- The area statement gains a commercial section.

## 2. Duplex / penthouse suites

**What the builder sets** (in the flat mix step)
- Duplex suites per tower, from 0 to 4.
- Size in carpet area, split over two levels. The default is 4,000 sq ft.
- Sale rate. The default is 20% above the flat rate.

**How it is placed**
- The top two floors of every tower become suite floors.
- They have the same footprint and core as the typical floor, divided into the suites.
- Each suite has its own internal stair between its two levels.
- If the suites don't fit the footprint, INDUS uses the largest count that fits and says so.

**Views**
- "Suite floor, lower" and "Suite floor, upper" appear beside the typical floor.
- Flat counts, area, FSI and revenue all include the suites.

## 3. Unit plans

- Every distinct flat type, plus each suite level, gets a furnished room layout. The family-home planner draws it, fitted to that flat's real footprint on the floor, with the entrance on the corridor side.
- The rooms come from the type:
  - 2BHK: living and dining, kitchen, 2 bedrooms, 2 baths, balcony.
  - 3BHK and 4BHK: one more bedroom and bath for each.
  - Suites: add a family lounge, a dressing room and a terrace.
- **Where you see it:**
  - the typical floor shows each flat with its rooms;
  - a new "Flat plans" view lists every type at a larger scale with room sizes;
  - clicking a flat opens its plan.
- **Exports:** a DXF and a PNG for each unit plan. The CSV gains a room-area table per flat type.
- The search for the unit plans shows on the live canvas like the main search: its real attempts, rejections and counts.

## Agents and change requests

- New requests understood, for example:
  - "no shops", "20% commercial", "bigger shops", "add a supermarket";
  - "2 duplex suites per tower", "no suites";
  - "bigger master bedroom in 3BHK".
- The summary covers shops and suites. The rules library gains notes on mixed-use FSI, commercial parking and duplex units.

## Order of work

1. Suites in the solver, money and views.
2. The shopping block in the solver, rules, money and views.
3. Unit plans: footprint to room plan, the floor and flat-plan views, and exports.
4. Wizard steps, change requests, agent summary and rules notes.
5. Tests, browser check, then report and ask before pushing.

## Not in phase 2

- Land that isn't a rectangle.
- Office floors, and selling or leasing commercial space by rent.
- City-specific rule sets beyond editing the defaults.
