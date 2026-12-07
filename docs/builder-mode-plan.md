# INDUS for builders: project feasibility (phase 1 plan)

INDUS gets two modes:

- **For families** is what exists today: one house on one plot, room by room.
- **For builders** is new: a whole residential project. The builder describes the land, the flat mix and their rates. INDUS lays out the towers, roads, parking and park, draws a typical floor of each tower, and produces a feasibility report covering area, compliance and money.

Decisions already made:
- **Rules:** generic India rules (NBC 2016 plus the Model Building Bye-Laws 2016), with every number editable per project.
- **Report:** area and money.
- **Land:** a rectangle with one or more road sides.
- **Drawings:** a site plan plus a typical floor plan.

## 1. What the builder tells us (builder wizard)

| Step | Questions | Notes |
|---|---|---|
| **Land** | Width × depth (ft, m or acres), which sides touch a road and each road's width | Road width drives allowed height and FSI in most bylaws |
| **Rules** | Pre-filled, all editable: base FSI, purchasable premium FSI, max ground coverage %, max height, setbacks by height, tower spacing, fire road width, open space %, parking per flat | Collapsed by default ("Generic India") with an "Edit rules" view |
| **Flat mix** | A table: type (1/2/3/4 BHK, penthouse, custom), carpet area each, and count or % share. Optional: floors wanted, number of towers, or "let INDUS decide" | e.g. 120 × 2BHK of 1,050 sq ft and 80 × 3BHK of 1,450 sq ft |
| **Amenities & parking** | Clubhouse, pool, park, kids' play area, jogging track; parking as basement levels, stilt, podium or surface | |
| **Money** | Land cost, construction rate per sq ft (towers, basement, podium separately), sale rate per sq ft, parking price, approval and premium FSI costs, soft costs % | Rates are user inputs; we never invent market prices |
| **Anything specific** | A free-text prompt, like the family mode | "Keep towers away from the highway", "park in the middle" |

A one-line brief also works, for example "5 acre plot, two roads, 60% 2BHK 1,100 sq ft, 40% 3BHK 1,500 sq ft, G+20, clubhouse and pool". The agents prefill the wizard from it, the same way the family mode does.

## 2. Engine (deterministic TypeScript in `lib/project/`, no LLM needed)

The language models read the brief and review the result. Geometry and numbers always come from code, so the figures are exact and repeatable.

- **`regs.ts`: rule set.** The Generic India defaults, all editable:
  - **Setbacks:** they grow with height, following the NBC table. Up to 10 m tall: 3 m; 15 m: 5 m; 18 m: 6 m; 21 m: 7 m; 24 m: 8 m; 27 m: 9 m; 30 m: 10 m; 35 m: 11 m; 40 m: 12 m; 45 m: 13 m; 50 m: 14 m; 55 m and above: 16 m.
  - **Spacing between towers:** based on the taller tower's height.
  - **Fire access:** a 6 m fire tender road, with 2 stairs and a fire lift above 15 m.
  - **Lifts:** the number of lifts follows from flats per floor and height.
  - **Open space:** recreational open space as a % of land.
  - **Parking:** ECS per flat by carpet band, plus visitor parking %.
  - **What counts towards FSI:** a list of flags. Stilt, basement, lift machine rooms and refuge areas are excluded by default.
- **`areas.ts`: area conversions.** Carpet area becomes built-up area (walls and balconies), then saleable area (common-area loading %). These areas give the FSI area, the coverage and the saleable area.
- **`plate.ts`: floor plates.** Typical floor types:
  - **Point block:** 4 to 6 flats around one core.
  - **Linear double-loaded:** 6 to 10 flats along a corridor with 2 cores.
  - Each plate gets its size, its core (lifts, 2 stairs, lobby, shafts) and which flats sit where. Flats are drawn as blocks with type and carpet area, not furnished.
- **`massing.ts`: the search.** It tries tower count × floors × plate type × arrangement: rows along the long side, a perimeter ring or a central park.
  - **Constraints:** setbacks at that height, tower spacing, a fire road loop, ground coverage, the height cap and FSI.
  - **Ground:** remaining land is split into a park (largest contiguous piece), clubhouse, surface parking and drop-off.
  - **Parking:** any shortfall becomes the number of basement levels needed.
  - **Output:** about 300 candidates, best 3 kept.
- **`mix.ts`: flat allocation.** It spreads the target flat mix across towers and floors, and reports any shortfall or surplus per type.
- **`feasibility.ts`: the report.**
  - **Area statement:** land, permissible FSI area, proposed FSI area, coverage, open space and parking (required vs provided), saleable area, and units by type.
  - **Money:** land, construction by part (towers, basement, podium, site works), approvals and premium FSI, and soft costs, giving total cost. Revenue comes from flats plus parking sales.
  - **Results:** profit, margin, cost per saleable sq ft, and the break-even sale rate.
  - **Sensitivity:** profit at sale rate ±10%.
- **`score.ts`: ranking.** Options are scored on four things:
  - how closely they match the asked-for flat mix;
  - how much of the allowed FSI they use;
  - compliance, where any hard failure means the option is rejected;
  - profit.
  Plain-English checks come with the score, like those in the family mode ("Tower B is 4 m too close to Tower A for its height").

## 3. Agents (the existing LangGraph pipeline, with project nodes)

1. **parse:** reads the brief or wizard into `ProjectRequirements` (zod). A heuristic fallback keeps it working without an API key, as today.
2. **retrieve:** RAG over a new `knowledge/project-bylaws.md`, covering FSI, high-rise setbacks, fire norms, parking, open space and lifts, so the rules used are cited.
3. **solve:** the massing search above.
4. **review:** a critic agent suggests fixes, such as "add one basement level", "switch to point blocks to free a central park" or "the 4BHK target can't fit at this FSI". The search re-runs once.
5. **explain:** a short summary of why the best option looks the way it does.

The API is `POST /api/project` with the same streaming as `/api/plan`. Live agent cursors on the site canvas reuse `LiveCursors`.

## 4. Screens

- **Landing page:** the hero gets two doors, "For families" (the current flow) and "For builders" (new). A builders section explains the feasibility report.
- **`/projects` studio,** same look as the family studio:
  - **Left:** land and rules summary, and the conversation.
  - **Centre:** the **site plan**, showing plot, setbacks, roads, towers labelled with floors and flat counts, parking, park, clubhouse and north arrow. Tabs switch to the **typical floor** of each tower. Variant tabs A/B/C and Compare work as today.
  - **Right:** the feasibility report, with compliance checks (pass/fail), the area statement, money and sensitivity.
  - **Agents build it on the canvas:** a site crew, a tower crew, a parking crew and a landscape crew. This reuses the `AgentBuild` replay with a project tool palette: tower, road, parking bay, park, clubhouse, pool, trees.
  - **Changes bar:** "add one more tower", "make the park bigger", "more 3BHK", "raise sale rate to 9,000".
- **Exports:**
  - DXF of the site plan and of each typical floor, using the existing DXF writer.
  - CSV and printable PDF of the area statement and money.
  - JSON of the whole project.
- **Storage:** projects save in the browser like family plans, with versions and undo.

## 5. Build order

1. **Engine and tests:** `regs`, `areas`, `plate`, `mix`, `massing`, `feasibility`. Unit and fuzz tests cover:
   - towers stay inside setbacks;
   - spacing is respected;
   - the fire road is continuous;
   - FSI and coverage stay within limits;
   - parking meets the requirement;
   - money adds up.
2. **Knowledge and agents:** `project-bylaws.md`, a re-built RAG index, the project nodes and `/api/project`.
3. **Studio:** the builder wizard, site plan view, typical floor view and feasibility panel.
4. **Live build:** the agent build replay for projects, and the changes bar.
5. **Landing page and exports:** the two-door landing page, DXF, CSV and PDF.
6. **Checks and deploy:** unit tests, fuzz, `tsc`, `next build`, a browser run of a sample 5-acre project, then push.

## 6. Limits of phase 1

- **Land shape:** rectangular land only. Irregular plots are a later phase.
- **Rules:** generic India defaults. City presets (Maharashtra UDCPR, BBMP, Delhi MPD) are later additions to the same rule set.
- **Flats:** shown as blocks on the typical floor. Room-by-room flat interiors, using the family solver, are later.
- **Money:** a static total, with no month-by-month cash flow or IRR.
- **Output:** concept feasibility for early decisions. It is not an approval drawing, and the local authority's rules decide.

## Phase 2

To be defined with you once phase 1 is done.
