# Phase 3: food outlets, restaurants and hotels

Phase 1 plans homes. Phase 2 plans group housing with towers, shops and suites.
Phase 3 adds a third mode, **Food & hospitality**, for:

- restaurants, cafés, quick-service outlets, bars, food-court stalls and cloud kitchens (3a, 3b);
- hotels, with their restaurants, banquets and back-of-house (3c);
- fitting out the shops in a builder project (3d).

Like the rest of INDUS, it stays free to run, works without an AI key, and uses Indian rules and rupee costs.

**Why it builds on the home planner.** A restaurant or café is one space divided into zones and filled with equipment: a floor plan, like a home. So phase 3 reuses the home pipeline:

- the room layout solver (`lib/solver/`);
- the furniture placer and its catalog (`lib/solver/furniture.ts`, `lib/catalog/items.ts`);
- the agents (`lib/agents/`), the build animation and the 3D engine (`app/components/iso/`).

Hotels reuse the builder's tower floors (`lib/project/plate.ts`, `units.ts`) for their room floors.

**What makes it useful is the kitchen logic, not just the size of the inventory.**

- Every equipment item carries its needs: gas, power, water, drain and exhaust. The agents check them; a burner is only placed well under the hood on a wall that can vent.
- Flow rules decide whether a layout is good: goods in, stores, prep, cooking, the pass, the dining room, with dirty dishes coming back by a separate route.
- The menu drives the equipment, and the seat count drives the sizes.

**About the numbers.** Values marked *starting value* are common industry rules of thumb, used as adjustable defaults. They are not legal requirements. Legal minimums (washroom counts, exits, parking, fire safety, food hygiene) come from the actual codes and are cited in the checks (step 3b-3); none are taken from memory.

---

## 3a. Food outlets, in 2D

### 3a.1 Venue types

| Venue | Dining space per seat (*starting value*) | Kitchen and stores vs dining (*starting value*) | Notes |
|---|---|---|---|
| Fine dining | 18–20 sq ft | 35–45% | Table service, private dining room common |
| Casual dining / family restaurant | 12–15 sq ft | 30–40% | Most common Indian format |
| Café / bakery café | 10–14 sq ft | 15–25% | Display counter, coffee bar, limited hot kitchen |
| Quick service (QSR) | 10–12 sq ft | 25–35% | Counter ordering, pickup, delivery shelf |
| Bar / pub | 10–12 sq ft | 20–30% | Bar counter, back bar, cold storage |
| Food-court stall / kiosk | Shared seating | Mostly kitchen | Counter frontage matters most |
| Cloud kitchen | None (no dining) | 80–90% of the area | Rider waiting area, packing station, several brands |
| Banquet / party hall | 10–12 sq ft per guest | Separate kitchen, or reheat and serve | Returns in hotels (3c) |

Launch order: café, quick service, casual dining and cloud kitchen first; fine dining, bars, stalls and banquets next.

### 3a.2 What the setup asks (7 steps)

The setup works like the home and builder setups: each step has defaults, "Use the defaults for the remaining steps" skips ahead, and the last step takes free text.

**Step 1: Site**

- **Where:** standalone plot; a space in an existing building or mall; or a shop from an INDUS builder project (3d).
- **Size:** width × depth, in feet or metres.
- **Road:** road side(s) and road width; the guest entrance side; whether a separate service entrance is possible (yes/no, and which side).
- **Floors:** ground only, ground + mezzanine, or ground + 1, with a stair, and a lift yes/no.
- **Ceiling height:** this drives exhaust ducts and whether a mezzanine fits.
- **Existing services** (for a space in a building): gas line yes/no, drain point yes/no, exhaust shaft yes/no, and where each is.

**Step 2: Concept**

- **Venue type:** from 3a.1.
- **Cuisine** (several allowed): North Indian, South Indian, Chinese, continental, pizza, bakery, café, biryani, tandoor, sweets, juice and shakes.
- **Food:** veg only, non-veg, or both. Both can mean separate veg and non-veg cooking areas, which is common in Indian kitchens. Jain kitchen yes/no.
- **Service style:** table service, order at counter, self-service, buffet, or delivery only.
- **Alcohol:** yes/no. Yes adds a bar and back bar, and brings licence rules into the checks.
- **Hours:** breakfast, lunch, dinner or all-day. This drives peak covers.
- **Open (live) kitchen:** yes/no.

**Step 3: Seating capacity**

- **Seats:** a number, or "as many as fit".
- **Seating mix:** 2-seaters, 4-seaters, 6-seaters, booths, bar stools, high tables, communal tables (percentages, with defaults for each venue type).
- **Private dining room:** yes/no, and how many seats.
- **Outdoor seating:** yes/no, and how many seats (placed in the open part of the plot).
- **Waiting area:** yes/no.
- **Wheelchair-accessible seating:** always included, at least the legal minimum.
- **Table turns per meal:** used for kitchen sizing and revenue.

**Step 4: Kitchen and back of house**

- **Kitchen type:** full kitchen, finishing kitchen (food made elsewhere), or central kitchen supplying other outlets.
- **Menu size:** small, medium or large. This drives how much equipment is needed.
- **Specialist equipment:** tandoor yes/no, in-house bakery yes/no, pizza oven yes/no.
- **Cold storage:** a walk-in cold room, or reach-in fridges only.
- **Dishwashing:** machine or manual.
- **Gas:** LPG cylinder bank or piped gas.
- **Staff:** count per shift. This sizes the staff room, lockers and staff toilet.
- **Delivery:** yes/no. Yes adds a packing station, a pickup shelf and a rider waiting area.
- **Garbage:** a wet/dry garbage room yes/no.

**Step 5: Guests, parking and amenities**

- **Parking:** yes/no.
  - **If yes:** car spaces and two-wheeler spaces. INDUS computes the legal minimum from seats or area, and the user can ask for more. Choose where it goes (front, side, back or basement), and valet drop-off yes/no.
  - **If no:** the checks flag it if the local rules require parking. For a space in an existing building or a mall, it assumes the building's parking and says so.
- **Washrooms:** separate men's and women's, plus an accessible toilet. Counts come from seats, using the code minimums.
- **Extras:** baby changing, smoking area, kids' play corner, live music or stage, signage on the front, outdoor menu board.

**Step 6: Money**

- **Budget:** a total, or "tell me what it costs".
- **Fit-out level:** economy, standard or premium. This changes equipment brands, finishes and furniture.
- **Average bill per head and expected occupancy:** used for revenue.
- **Running costs:** rent per month (if leased), staff cost and food cost %.
- **Outputs:** setup cost (equipment, fit-out, furniture, licences), monthly running cost, break-even point and payback.

**Step 7: Rules and anything specific**

- **City or state:** picks the local rules.
- **Vastu:** off, soft or strict (for example, the kitchen and burners in the south-east). The home planner already supports this.
- **Free text:** for example "dosa counter visible from the entrance", "jain kitchen separate" or "space for 2 delivery brands".

### 3a.3 Zones

New zone types, alongside the home room types in `lib/schema.ts`:

| Area | Zones |
|---|---|
| Front of house | Entrance and waiting, dining room, bar, private dining room, billing counter, washrooms (men, women, accessible), outdoor seating |
| Kitchen | Hot line, tandoor and specialist stations, prep (veg and non-veg if separated), cold storage, dry store, dishwashing, pass, packing (delivery) |
| Back of house | Receiving, service corridor, staff room and lockers, staff toilet, office, garbage room, gas bank (outside, ventilated), electrical room |
| Site | Parking, drop-off, service yard, outdoor seating |

### 3a.4 Flow rules (layout agent)

- **Two entrances:** guests and service never share a door, if the site allows. If it doesn't, the checks say so.
- **One-way food flow:** receiving → stores → prep → cooking → pass → dining.
- **Dirty dishes** come back to dishwashing by a separate route, not across the hot line.
- **No customer route through the kitchen;** washrooms are reached from the dining room, not the kitchen.
- **Hot line on an outside wall or the exhaust shaft,** so the hood can vent.
- **Gas bank outside,** ventilated, near the hot line, so the gas pipe stays short.
- **Cold storage away from the hot line,** next to receiving.
- **Bar and billing counter visible from the entrance.**
- **Open kitchen:** if chosen, the pass faces the dining room.
- **Veg and non-veg:** if separated, they get their own prep and cooking lines.

### 3a.5 Agents

The agents run as a LangGraph flow, like homes and the builder:

1. **Brief reader:** turns the setup and free text into a venue brief.
2. **Space plan agent:** works out the area for each zone from the seats, venue type and menu, using the *starting values* above. It reports requested vs achieved seats, with reasons if fewer fit.
3. **Layout agent:** places the zones with the flow rules (3a.4), reusing the home layout solver.
4. **Equipment agent:** picks and places the kitchen and bar equipment (3a.7).
5. **Seating agent:** furnishes the dining room (3a.8).
6. **Site agent:** parking, drop-off, outdoor seating and the service yard (3a.9).
7. **Checks agent:** compliance checks with sources (3b-3).
8. **Cost agent:** setup cost, running cost and break-even (3b-2).
9. **Explainer:** a plain-language summary of what was planned, what was traded off, and the risks.

**Plain-language edits** after a plan: for example "add 20 seats", "add a bar", "no parking", "make it veg only" or "move the tandoor to the open kitchen". The agent changes only what the request asks for, using the same guard as the builder (`keepAsked` in `lib/project/adjust.ts`).

### 3a.6 Equipment inventory

Each item carries:

- size, height and working space in front;
- gas load, power (kW, single or three phase), water in, drain;
- whether it needs a hood, and its heat output;
- price range for each fit-out level;
- the cuisines and venue types it suits;
- how it is placed: under a hood, against a wall, as an island, under a counter, or on a counter.

Target: about 200 items at launch, grown with finishes and sizes the same way as the furniture catalog.

| Group | Examples |
|---|---|
| Cooking | 2/3/4-burner Indian range, Chinese wok range, tandoor, dosa griddle, deep fryer, combi oven, pizza oven, bulk cooker, idli steamer, salamander |
| Exhaust and safety | Exhaust hoods, fire suppression, LPG cylinder bank, gas manifold |
| Refrigeration | 1/2/4-door reach-ins, under-counter chillers, deep freezers, walk-in cold rooms, bottle coolers, ice machines, display chillers, blast chillers |
| Prep | Steel work tables, 2/3-bowl sinks, vegetable cutter, dough kneader, planetary mixer, wet grinder, chapati machine |
| Washing | Hood-type dishwasher, pot-wash sink, pre-rinse, grease trap, waste bins |
| Storage | Steel racks, dry-store shelving, ingredient bins |
| Service and bar | Pass with hot holding, bain-marie, billing counter, display counter, coffee machine, juicer, bar counter, back bar, beer tap, delivery pickup shelf |
| Seating | 2/4/6-seat tables, booths, banquettes, bar stools, communal and outdoor tables, wheelchair spaces |
| Shop structures | Shopfront glazing, rolling shutter, signage fascia, kiosk, display gondolas, checkout counter |

### 3a.7 How equipment is chosen and placed

**The menu picks the equipment:**

| Cuisine | Equipment |
|---|---|
| North Indian | Tandoor, Indian range, bain-marie |
| South Indian | Dosa griddle, wet grinder, idli steamer |
| Chinese | Wok range |
| Pizza | Deck or wood-fired oven, dough kneader |
| Café | Espresso machine, display chiller, sandwich grill |
| Bakery | Planetary mixer, deck oven, proofer |

**Menu size and peak covers set the number of each item:** for example one 3-burner range or two, one walk-in cold room or several reach-in fridges.

**Placement:**

- cooking equipment in a line under a hood;
- sinks on the drain wall;
- fridges with a power point;
- working space in front of each line (*starting value*: about 1 m, more where two lines face each other).

### 3a.8 Seating

- Fits the seating mix to hit the seat count.
- Booths and banquettes go along walls; bar stools along the bar.
- Keeps a main aisle, and a wheelchair route from the entrance to the accessible seats and the accessible toilet.
- Shows every seat, and the count by type.

### 3a.9 Parking and outside

- Car and two-wheeler spaces, drop-off, outdoor seating and the service yard on the plot.
- Reuses the parking code from homes (`lib/solver/site.ts`) and the builder.
- With parking set to "no", the checks compare against the local requirement and flag a shortfall.

### 3a.10 Build steps

| Step | What's built | Done when |
|---|---|---|
| 3a-1 | Data model for venues and zones; the equipment inventory (~200 items with utility needs); the third mode switch | Inventory tests pass; the mode appears on the landing page |
| 3a-2 | The setup screens (3a.2) | Every input saves and reaches the agents |
| 3a-3 | Space plan and layout agents, with the flow rules | Cafés, quick service, casual dining and cloud kitchens all lay out with correct flow (tested) |
| 3a-4 | Equipment, seating and parking agents | Seat target met or explained; burners under the hood; parking yes/no both work |
| 3a-5 | Studio screen in 2D, plain-language edits, explanation | The full flow works end to end on the live site |

---

## 3b. 3D, the build animation, and what kitchen consultants need

| Step | What's built | Done when |
|---|---|---|
| 3b-1 | 3D view and build animation for kitchens and dining rooms: steel kitchen lines, hoods, cold rooms, tables and chairs, using the 3D engine in `app/components/iso/` | Agents visibly place equipment and tables; Turn and the Plan/3D switch work |
| 3b-2 | Equipment schedule, utilities drawing, costs and break-even | CSV and drawing export |
| 3b-3 | Rules researched and cited: fire safety, the National Building Code (NBC), food hygiene (FSSAI), local parking, liquor licence layout rules, accessibility | Each check shows pass or fail and its source clause |

**What you get out:**

- **Drawings:** the 2D plan, and the 3D view with agents building it.
- **Seat count:** seats achieved by type, with each seat drawn.
- **Area statement:** front of house, kitchen and back of house, with the kitchen share.
- **Equipment schedule (CSV):** item, quantity, size, gas, power, water, cost.
- **Utilities drawing:** gas line route, water and drain points, power points with loads, hood and duct positions.
- **Parking plan:** car and two-wheeler counts against the requirement.
- **Checks:** each with its citation, added to the rule documents in `knowledge/` and the retrieval index.
- **Money:** setup cost, monthly running cost, break-even.
- **Exports:** DXF and PNG/SVG, same as homes and the builder.
- **Score:** flow, capacity, compliance and cost, like the existing scores.

---

## 3c. Hotels

A hotel is a builder project with food outlets inside it, so 3c combines the two.

**What the setup asks**

- **Site:** plot size, roads and floors, as in the builder.
- **Category:** budget, 3-star, 4-star or 5-star. This sets room sizes and required facilities (to be cited in 3b-3 style).
- **Keys:** the number of rooms.
- **Room mix:** standard, deluxe and suites (percentages), with their sizes.
- **Food and drink:** which outlets (all-day dining, specialty restaurant, bar, room service). Each is planned with 3a.
- **Banquets and meetings:** yes/no, guest capacity, and whether halls can be divided.
- **Facilities:** pool, gym, spa, business centre, kids' area.
- **Parking:** yes/no, car and two-wheeler spaces, valet, coach bay.
- **Money:** budget, average room rate and occupancy, giving revenue per available room and payback.

**How it is planned**

- **Room floors** reuse the builder's tower floors (`lib/project/plate.ts`), with hotel rooms in place of flats: a corridor, the lift and stair core, housekeeping store and linen chute on each floor.
- **Room plans** reuse the flat plans (`lib/project/units.ts`) with a hotel-room inventory: king or twin beds, wardrobe, desk, minibar, safe, luggage rack and the bathroom.
- **The base (podium)** holds the lobby and reception, the outlets from 3a, banquet halls with their pre-function area, and back-of-house: main kitchen, laundry, housekeeping, staff areas, stores, receiving and the plant rooms.
- **Separate routes** for guests, staff and goods, and service lifts.
- **3D:** the tower and podium in the builder's 3D site view, with the room floors and a single room viewable inside.

**Inventory additions:** guest-room furniture, reception desk, lobby seating, housekeeping trolleys, laundry machines (washer-extractor, dryer, ironer), banquet round tables, stage, buffet counters.

| Step | What's built | Done when |
|---|---|---|
| 3c-1 | Hotel setup and data model; hotel-room inventory | A hotel brief saves and reaches the agents |
| 3c-2 | Room floors and room plans | Keys and room mix match the brief |
| 3c-3 | Podium with lobby, outlets (from 3a), banquets and back-of-house | Guest, staff and goods routes are separate |
| 3c-4 | 3D, checks with sources, money | A 100-key hotel plans end to end with its restaurant |

---

## 3d. Fit out the builder's shops

- In a builder project, click any shop to fit it out as a café, restaurant, pharmacy, grocery, salon, clothing store or bank branch.
- Food outlets use 3a inside the shop's walls, with the shop's frontage as the guest entrance and the service corridor behind as the service entrance.
- Other shops use a retail inventory: display gondolas, wall shelving, checkout counters, mannequins, fitting rooms, a storeroom.
- The fitted-out shops show in the shop floor's 3D view.

| Step | What's built | Done when |
|---|---|---|
| 3d-1 | Retail inventory and shop types | Inventory tests pass |
| 3d-2 | Fit-out from a shop in a builder project, for food and retail | A builder shop turns into a café or a store |
| 3d-3 | Fitted-out shops in the shop floor's 3D view | They show in 3D beside the empty shops |

---

## How each step ships

- Tests for every new rule and agent, the type check and the production build.
- Checked in the browser on desktop and on a phone.
- Committed and pushed only when the owner says so; Vercel deploys `main`.

## Proposed decisions (to confirm before 3a-1)

- **Where it lives:** a third mode, "Food & hospitality", next to Residential and Commercial.
- **Starting venues:** café, quick service, casual dining and cloud kitchen.
- **Rules:** Indian codes, with rupee costs.
