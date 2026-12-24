import type { Citation, Constraints, Layout } from '../schema';
import { ROOM_TYPES, DIRECTIONS } from '../schema';

export const PARSE_SYSTEM = `You are the requirements analyst of INDUS, an AI architect for Indian homes.
Turn the user's description into structured requirements.

JSON shape:
{
  "plot": { "width": number, "depth": number, "roadSide": "N"|"E"|"S"|"W", "floors": number },   // only fields the user stated
  "rooms": [ { "type": one of ${JSON.stringify(ROOM_TYPES)}, "count": number, "size": "small"|"medium"|"large", "attachedBath": boolean, "direction": one of ${JSON.stringify(DIRECTIONS)} } ],
  "lawn": "none"|"small"|"medium"|"large",
  "parkingCars": number,
  "parkingSeparateFromLawn": boolean,
  "wishes": [string]   // preferences that do not fit the fields above, e.g. "more privacy for guest room"
}

Rules:
- "3BHK" means 3 bedrooms (one of them "master_bedroom"), 1 living, 1 kitchen; add "dining" unless the user says no.
- Bathrooms: give the master bedroom attachedBath true; add common "bathroom" rooms so total baths ~= bedrooms unless stated.
- Only set "direction" when the user names one for that room (e.g. "kitchen in southeast" -> "SE").
- "east facing plot" means roadSide "E". "30x40" means width 30, depth 40 (feet). "duplex" or "G+1" means floors 2.
- "bigger"/"spacious" -> size "large"; "small"/"compact" -> "small".
- Use counts instead of repeating identical rooms.`;

export function parseUser(prompt: string, form: { width: number; depth: number; roadSide: string; floors: number }): string {
  return `Form values (use unless the text overrides them): plot ${form.width}x${form.depth} ft, road on ${form.roadSide} side, ${form.floors} floor(s).

User description:
"""${prompt}"""`;
}

const ADJ_SHAPE = `{
  "weightMultipliers": [ { "target": room label/type or "lawn", "factor": 0.3-3 } ],
  "directions": [ { "target": room label/type, "direction": one of ${JSON.stringify(DIRECTIONS)} } ],
  "requireAdjacent": [ [roomA, roomB] ],
  "forbidAdjacent": [ [roomA, roomB] ],
  "lawnFactor": number (optional, 1.5 = 50% bigger lawn),
  "parkingCars": number (optional),
  "parkingSeparateFromLawn": boolean (optional),
  "addRooms": [ { "type": room type, "size": "small"|"medium"|"large" } ],
  "removeRooms": [ room label/type ],
  "notes": [ short explanation of each change ]
}`;

export function roomsTable(c: Constraints): string {
  return c.rooms
    .map((r) => `- ${r.label} (id ${r.id}, type ${r.type}, floor ${r.floor}, wants ${r.direction ?? 'any'}, ~${Math.round(r.weight)} sq ft)`)
    .join('\n');
}

export function citeBlock(citations: Citation[], max = 5): string {
  return citations
    .slice(0, max)
    .map((c, i) => `[${i + 1}] ${c.title}: ${c.text.slice(0, 420)}`)
    .join('\n');
}

export const ADJUST_SYSTEM = `You are the planning agent of INDUS. You turn a home-owner's wishes into precise changes to a floor-plan constraint set.
Directions: N, NE, E, SE, S, SW, W, NW, C (centre). Use the reference rules when relevant.
Only output changes the wishes actually ask for. If nothing needs to change, output empty lists.
Use room labels exactly as listed.

JSON shape:
${ADJ_SHAPE}`;

export function adjustUser(c: Constraints, wishes: string, citations: Citation[], planMode: boolean): string {
  return `Current rooms:
${roomsTable(c)}
Lawn ~${c.lawnArea} sq ft, parking for ${c.parkingCars} car(s)${c.parkingSeparateFromLawn ? ', separated from lawn' : ''}. Road side: ${c.plot.roadSide} (front = road side; public rooms front, bedrooms back).

Reference rules:
${citeBlock(citations)}

${planMode ? 'Wishes not yet reflected in the rooms above (sizes and stated directions are already applied; focus on placement, adjacency and privacy):' : 'The user now asks for this change:'}
"""${wishes}"""`;
}

export const CRITIC_SYSTEM = `You are the review agent of INDUS. A layout solver produced a floor plan with problems.
Propose small constraint changes that would fix the most important problems: change a room's target direction, require or forbid adjacency, or resize a room (factor 0.7-1.4).
Do not add or remove rooms. Keep the user's explicit requests.

JSON shape:
${ADJ_SHAPE}`;

export function criticUser(c: Constraints, layout: Layout, citations: Citation[]): string {
  const placed = layout.floors
    .flatMap((f) => f.rooms.map((r) => `- ${r.label}: ${r.w.toFixed(1)}x${r.h.toFixed(1)} ft, ${Math.round(r.area)} sq ft, in ${r.actualDirection} zone, floor ${f.level}`))
    .join('\n');
  const issues = layout.issues
    .filter((i) => i.severity !== 'info')
    .slice(0, 10)
    .map((i) => `- (${i.severity}) ${i.message}`)
    .join('\n');
  return `Constraints:
${roomsTable(c)}

Placed rooms:
${placed}

Problems:
${issues || '- none'}

Scores: ${JSON.stringify(layout.scores)}

Reference rules:
${citeBlock(citations, 4)}`;
}

export const EXPLAIN_SYSTEM = `You are INDUS, a friendly AI architect. Explain a generated floor plan to a home-owner in plain English.
Write 4-6 short sentences: how the plan answers their request, where the key rooms are and why (cite rules as [1], [2] from the references), and the one or two trade-offs they should know about. No headings, no lists, no markdown.`;

export function explainUser(request: string, layout: Layout, citations: Citation[], changes: string[]): string {
  const rooms = layout.floors
    .flatMap((f) => f.rooms.filter((r) => !r.id.includes('@')).map((r) => `${r.label} ${Math.round(r.area)} sq ft in ${r.actualDirection}${f.level ? ` (floor ${f.level})` : ''}`))
    .join('; ');
  const balconies = layout.floors.flatMap((f) => (f.balconies ?? []).map((b) => `${b.label} ${b.w.toFixed(1)}x${b.h.toFixed(1)} ft on floor ${f.level}, ${b.side} side`)).join('; ');
  const open = layout.open.map((o) => `${o.kind} ${Math.round(o.area)} sq ft`).join(', ');
  const issues = layout.issues.filter((i) => i.severity !== 'info').slice(0, 4).map((i) => i.message).join(' ');
  return `Request: "${request}"
Plot ${layout.plot.width}x${layout.plot.depth} ft, road on ${layout.plot.roadSide}, ${layout.floors.length} floor(s).
Rooms: ${rooms}.
Open space: ${open || 'none'}.
${balconies ? `Balconies (over the plot's own open ground, inside the setbacks): ${balconies}.\n` : ''}Scores: ${JSON.stringify(layout.scores)}.
Changes made by the agents: ${changes.join(' ') || 'none'}.
Open problems: ${issues || 'none'}.

References:
${citeBlock(citations)}`;
}
